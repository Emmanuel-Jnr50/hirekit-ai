import { NextResponse } from 'next/server';
import { ANALYTICS_EVENTS } from '@/lib/analytics/events';
import { captureServerEvent } from '@/lib/analytics/server';
import { AIConfigError } from '@/lib/ai/provider';
import { CVExtractionError, extractCVText } from '@/lib/cv/extract-text';
import { parseCVTextToStructuredData } from '@/lib/cv/parse';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
// Parsing + an AI call can exceed Vercel's short default timeout.
export const maxDuration = 60;

const MAX_UPLOADS_PER_HOUR = 10;
const MAX_FILE_BYTES = 4 * 1024 * 1024; // keep under Vercel request body limits

function isMissingBucketError(error: unknown) {
  const e = error as { message?: string; statusCode?: string | number; error?: string };
  const msg = `${e?.message ?? ''} ${e?.error ?? ''}`.toLowerCase();
  return e?.statusCode === '404' || e?.statusCode === 404 || msg.includes('bucket not found') || msg.includes('not found');
}

function getFileExtension(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  return 'bin';
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: 'Could not read the uploaded file. Please use a PDF/DOCX under 4MB and try again.' },
        { status: 400 },
      );
    }
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please choose a CV file.' }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'CV file is too large. Maximum size is 4MB. Export a smaller PDF/DOCX and try again.' },
        { status: 413 },
      );
    }

    const { data: allowed, error: rateError } = await supabase.rpc('check_rate_limit', {
      p_user_id: user.id,
      p_kind: 'cv_upload',
      p_limit: MAX_UPLOADS_PER_HOUR,
      p_window_seconds: 3600,
    });

    if (rateError) {
      console.error('Rate limit check failed', rateError);
      return NextResponse.json({ error: 'Could not verify rate limit. Please try again.' }, { status: 500 });
    }
    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many uploads. Please wait a bit before trying again.' },
        { status: 429 },
      );
    }

    const text = await extractCVText(file);
    const parsed = await parseCVTextToStructuredData(text);

    const admin = createAdminClient();
    const ext = getFileExtension(file.name);
    const path = `${user.id}/${Date.now()}.${ext}`;

    // Ensure the storage bucket exists. If it's missing in production, attempt to
    // create it with the service role so uploads don't fail for all users.
    const { data: bucket, error: bucketError } = await admin.storage.getBucket('cvs');
    if (bucketError || !bucket) {
      if (!bucketError || isMissingBucketError(bucketError)) {
        const { error: createError } = await admin.storage.createBucket('cvs', {
          public: false,
          fileSizeLimit: '4MB',
          allowedMimeTypes: [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ],
        });
        if (createError && !isMissingBucketError(createError) && !`${createError.message}`.toLowerCase().includes('already exists')) {
          console.error('Storage bucket create failed', createError);
        }
      } else {
        // Non-"missing" lookup errors (permissions/network) — log but still try upload.
        console.error('Storage bucket lookup failed', bucketError);
      }
    }

    const { error: uploadError } = await admin.storage.from('cvs').upload(path, file, {
      upsert: true,
      contentType: file.type || undefined,
      cacheControl: '3600',
    });

    // If file storage fails (e.g. bucket missing/misconfigured), still save the
    // parsed CV data so users are not blocked from generating kits.
    let storedFilePath: string | null = path;
    let storageWarning: string | null = null;
    if (uploadError) {
      console.error('CV upload failed', uploadError);
      storedFilePath = null;
      storageWarning = isMissingBucketError(uploadError)
        ? 'CV parsed, but file storage is not set up (Supabase bucket "cvs" missing). Your parsed CV was saved; ask the admin to create a private "cvs" bucket.'
        : 'CV parsed, but the original file could not be stored. Your parsed CV was saved and you can still generate kits.';
    }

    // Best-effort cleanup of previous file after successful upload.
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('cv_file_path')
      .eq('id', user.id)
      .maybeSingle();

    if (storedFilePath && existingProfile?.cv_file_path && existingProfile.cv_file_path !== storedFilePath) {
      await admin.storage.from('cvs').remove([existingProfile.cv_file_path]).catch(() => undefined);
    }

    const now = new Date().toISOString();
    const profileUpdate = {
      cv_file_name: file.name,
      cv_data: parsed as unknown as import('@/types/database').Json,
      cv_parsed_at: now,
      ...(storedFilePath ? { cv_file_path: storedFilePath } : {}),
    };

    const { error: updateError } = await admin
      .from('profiles')
      .update(profileUpdate)
      .eq('id', user.id);

    if (updateError) {
      console.error('Profile CV update failed', updateError);
      return NextResponse.json({ error: 'Could not save parsed CV data.' }, { status: 500 });
    }

    await captureServerEvent(user.id, ANALYTICS_EVENTS.cvUploaded, {
      file_type: ext,
      file_size: file.size,
      skills_count: parsed.skills.length,
      experience_count: parsed.experience.length,
      file_stored: Boolean(storedFilePath),
    });

    return NextResponse.json({
      ok: true,
      cv: parsed,
      fileName: file.name,
      parsedAt: now,
      warning: storageWarning,
    });
  } catch (err) {
    if (err instanceof CVExtractionError || err instanceof AIConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('CV upload route error', err);
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    const message = err instanceof Error ? err.message : '';
    const isMissingEnv = message.includes('Missing required environment variable');
    const friendly =
      status === 503 || status === 429
        ? 'The AI service is temporarily busy. Please wait a moment and try again.'
        : status === 413
          ? 'This CV file is too large. Please upload a PDF/DOCX under 4MB.'
          : isMissingEnv
            ? 'The server is missing a required configuration value. Please contact support.'
            : process.env.NODE_ENV === 'development' && message
              ? `CV processing failed: ${message}`
              : 'Something went wrong while processing your CV. Please try again.';
    return NextResponse.json({ error: friendly }, { status: status >= 500 ? 502 : status });
  }
}
