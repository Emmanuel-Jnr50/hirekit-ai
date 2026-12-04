import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database';

export const runtime = 'nodejs';

const UpdateSchema = z.object({
  result: z.object({
    tailored_cv: z.string().max(30_000),
    cover_letter: z.string().max(20_000),
    match_score: z.number().int().min(0).max(100),
    missing_skills: z.array(z.string().max(120)).max(60),
    matched_skills: z.array(z.string().max(120)).max(60),
    cv_highlights: z
      .array(
        z.object({
          text: z.string().min(1).max(500),
          reason: z.string().max(200).optional(),
        }),
      )
      .max(12)
      .optional(),
    interview_questions: z
      .array(
        z.object({
          question: z.string().max(500),
          answer: z.string().max(4000).optional(),
          outline: z.array(z.string().max(1000)).max(12).default([]),
        }),
      )
      .max(20),
  }),
});

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabase
    .from('kits')
    .select('*')
    .eq('id', params.id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !data) return NextResponse.json({ error: 'Kit not found' }, { status: 404 });
  return NextResponse.json({ ok: true, kit: data });
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await request.json().catch(() => null);
  const body = UpdateSchema.safeParse(raw);
  if (!body.success) {
    return NextResponse.json({ error: 'Invalid kit data.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('kits')
    .update({
      result: body.data.result as unknown as Json,
      match_score: body.data.result.match_score,
      missing_skills: body.data.result.missing_skills,
    })
    .eq('id', params.id)
    .eq('user_id', user.id);

  if (error) {
    console.error('Kit update failed', error);
    return NextResponse.json({ error: 'Could not save changes.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: deleted, error } = await supabase
    .from('kits')
    .delete()
    .eq('id', params.id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('Kit delete failed', error);
    return NextResponse.json({ error: 'Could not delete that kit.' }, { status: 500 });
  }
  if (!deleted) return NextResponse.json({ error: 'Kit not found' }, { status: 404 });

  return NextResponse.json({ ok: true });
}
