'use client';

import { useState } from 'react';
import MemberForm, { toForm, type Member } from '../member-form';

export default function EditForm({ member, returnUrl }: { member: Member; returnUrl: string }) {
  const [form, setForm] = useState(() => toForm(member));
  return <MemberForm member={member} form={form} setForm={setForm} returnUrl={returnUrl} />;
}
