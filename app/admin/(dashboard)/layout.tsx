import { AdminNav } from "@/components/admin-panel/AdminNav";

export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <AdminNav />
      <main className="mx-auto w-full max-w-[1680px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
