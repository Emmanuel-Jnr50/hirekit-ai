import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { KitView } from '@/components/kit/kit-view';
import { createClient } from '@/lib/supabase/server';
import type { Kit } from '@/types/database';

export const metadata: Metadata = { title: 'Application Kit' };

export default async function KitPage({ params }: { params: { id: string } }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data, error } = await supabase
    .from('kits')
    .select('*')
    .eq('id', params.id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !data) notFound();

  return <KitView kit={data as Kit} />;
}
