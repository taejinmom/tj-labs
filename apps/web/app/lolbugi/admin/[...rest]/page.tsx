import { notFound } from 'next/navigation';

// 없는 관리 주소도 메뉴가 있는 화면에서 안내
export default function Missing() {
  notFound();
}
