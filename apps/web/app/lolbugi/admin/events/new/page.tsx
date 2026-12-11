'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BackLink, PageHeader } from '@/components/ui/admin-kit';
import { safeReturn } from '@/components/ui/safe-return';
import EventForm from '../event-form';

export default function NewEventPage() {
  return (
    <Suspense>
      <NewEvent />
    </Suspense>
  );
}

function NewEvent() {
  const router = useRouter();
  const returnUrl = safeReturn(useSearchParams().get('return'), '/lolbugi/admin/events');
  return (
    <main className="mx-auto max-w-5xl">
      <BackLink href={returnUrl} />
      <PageHeader title="행사 추가" />
      <EventForm
        onSaved={(id) => {
          router.push(`/lolbugi/admin/events/${id}?return=${encodeURIComponent(returnUrl)}`);
          router.refresh();
        }}
        onCancel={() => router.push(returnUrl)}
      />
    </main>
  );
}
