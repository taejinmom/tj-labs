import AdminNav from './admin-nav';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-theme">
      <AdminNav />
      {children}
    </div>
  );
}
