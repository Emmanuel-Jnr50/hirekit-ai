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
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please choose a CV file.' }, { status: 400 });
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

    const { data: bucket, error: bucketError } = await admin.storage.getBucket('cvs');
    if (bucketError || !bucket) {
      console.error('Storage bucket lookup failed', bucketError);
      return NextResponse.json(
        {
          error:
            process.env.NODE_ENV === 'development' && bucketError
              ? `Storage bucket "cvs" is unavailable: ${bucketError.message}`
              : 'Storage bucket "cvs" not found. Create a private bucket named cvs in Supabase Storage.',
        },
        { status: 500 },
      );
    }

    const { error: uploadError } = await admin.storage.from('cvs').upload(path, file, {
      upsert: true,
      contentType: file.type || undefined,
      cacheControl: '3600',
    });

    if (uploadError) {
      console.error('CV upload failed', uploadError);
      return NextResponse.json(
        {
          error:
            process.env.NODE_ENV === 'development'
              ? `Could not store your CV file: ${uploadError.message}`
              : 'Could not store your CV file. Please try again.',
        },
        { status: 500 },
      );
    }

    // Best-effort cleanup of previous file after successful upload.
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('cv_file_path')
      .eq('id', user.id)
      .maybeSingle();

    if (existingProfile?.cv_file_path && existingProfile.cv_file_path !== path) {
      await admin.storage.from('cvs').remove([existingProfile.cv_file_path]).catch(() => undefined);
    }

    const now = new Date().toISOString();
    const { error: updateError } = await admin
      .from('profiles')
      .update({
        cv_file_path: path,
        cv_file_name: file.name,
        cv_data: parsed as unknown as import('@/types/database').Json,
        cv_parsed_at: now,
      })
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
    });

    return NextResponse.json({
      ok: true,
      cv: parsed,
      fileName: file.name,
      parsedAt: now,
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
    const friendly =
      status === 503 || status === 429
        ? 'The AI service is temporarily busy. Please wait a moment and try again.'
        : 'Something went wrong while processing your CV. Please try again.';
    return NextResponse.json({ error: friendly }, { status: status >= 500 ? 502 : status });
  }
}
