import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { AppearanceSettings, OrganiseSettings, PasswordForm, PreferencesForms, ProfileForm } from "@/components/settings/settings-forms";
import { getUserContext } from "@/lib/data/session";

export const metadata: Metadata = { title: "Settings" };

const SECTIONS = [
  ["profile", "Profile"],
  ["planning", "Planning"],
  ["focus", "Focus"],
  ["notifications", "Notifications"],
  ["organise", "Categories and tags"],
  ["appearance", "Appearance"],
  ["security", "Password"],
];

export default async function SettingsPage() {
  const ctx = await getUserContext();
  return (
    <div>
      <PageHeader title="Settings" />
      <div className="grid gap-8 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-20 space-y-0.5 text-sm">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="block rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          <ProfileForm fullName={ctx.profile.full_name ?? ""} timezone={ctx.timezone} email={ctx.email} />
          <PreferencesForms />
          <OrganiseSettings />
          <AppearanceSettings />
          <PasswordForm email={ctx.email} />
        </div>
      </div>
    </div>
  );
}
