'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { BackLink, PageHeader } from '@/components/ui/admin-kit';
import { safeReturn } from '@/components/ui/safe-return';
import MemberForm, { toForm, type MemberFormState } from '../member-form';
import { parseTemplate } from './parse-template';

const TEMPLATE_EXAMPLE = `이름 : 홍길동
생년월일 : 95.11.20
거주지 : 충북
탑티어 : 다3
현티어 : 에4
아이디 : 소환사명#KR1
주라인 : 탑
부라인 : 그 외`;

export default function NewMemberPage() {
  return (
    <Suspense>
      <NewMemberForm />
    </Suspense>
  );
}

function NewMemberForm() {
  const returnUrl = safeReturn(useSearchParams().get('return'), '/lolbugi/admin/members');
  const [template, setTemplate] = useState('');
  const [form, setForm] = useState<MemberFormState>(() => toForm(null));
  const [unmatched, setUnmatched] = useState<Array<{ key: string; value: string }>>([]);

  const handleParse = () => {
    const { parsed, unmatched } = parseTemplate(template);
    const filled = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v)]));
    setForm((prev) => ({ ...prev, ...filled }));
    setUnmatched(unmatched);
    const n = Object.keys(parsed).length;
    if (n) toast.success(`${n}개 칸을 채웠습니다`);
    else toast.error('읽을 수 있는 내용이 없습니다');
  };
  const handleReset = () => {
    setTemplate('');
    setForm(toForm(null));
    setUnmatched([]);
  };

  return (
    <main className="mx-auto max-w-5xl">
      <BackLink href={returnUrl} />
      <PageHeader title="회원 추가" />

      <section className="rounded-md border border-border bg-card p-4 sm:p-5">
        <h2 className="text-sm font-semibold">가입 인사 붙여넣기</h2>
        <textarea
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          rows={8}
          aria-label="가입 인사"
          placeholder={TEMPLATE_EXAMPLE}
          className="form-input mt-3"
        />
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={handleParse} disabled={!template.trim()} className="btn-primary min-h-10">아래 칸 채우기</button>
          <button type="button" onClick={handleReset} className="btn-ghost min-h-10">초기화</button>
        </div>
        {unmatched.length > 0 && (
          <div className="mt-3 rounded-md border border-border p-3 text-sm text-muted-foreground">
            <div className="font-medium">채우지 못한 내용 {unmatched.length}개</div>
            {unmatched.map((u, i) => <div key={i}>{u.key} : {u.value}</div>)}
          </div>
        )}
      </section>

      <MemberForm member={null} form={form} setForm={setForm} returnUrl={returnUrl} />
    </main>
  );
}
