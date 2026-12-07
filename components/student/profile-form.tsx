"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Info,
  TriangleAlert,
  Upload,
  Users,
} from "lucide-react";

import { updateStudentProfile } from "@/app/student/profile/actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invalidSlotIndicesForPreference } from "@/lib/scheduling-window";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import Link from "next/link";

type StudyMode = "group" | "independent";
type Preference = "in_person" | "online" | "no_preference";

type Profile = {
  user_id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  preference: Preference | null;
  study_mode: StudyMode;
  profile_picture_url: string | null;
  bio: string | null;
  group_study_agreement_accepted: boolean | null;
  hasAssignedGroup: boolean;
};

const BIO_MAX = 500;
const AVATAR_MAX_BYTES = 3 * 1024 * 1024;

const PREFERENCE_OPTIONS: {
  value: Preference;
  label: string;
  description: string;
}[] = [
  {
    value: "in_person",
    label: "In-person",
    description: "Meet on campus.",
  },
  {
    value: "online",
    label: "Online",
    description: "Meet virtually.",
  },
  {
    value: "no_preference",
    label: "No preference",
    description: "Either works for me.",
  },
];

function formatPhoneNumber(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function getInitials(name: string | null, fallbackEmail: string) {
  const source = name?.trim() || fallbackEmail;
  const parts = source.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default function ProfileForm({
  profile,
  showCompletionNotice = false,
  availabilitySlotIndices = [],
}: {
  profile: Profile;
  showCompletionNotice?: boolean;
  availabilitySlotIndices?: number[];
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const defaultPreference: Preference = profile.preference ?? "no_preference";
  const [studyMode, setStudyMode] = useState<StudyMode>(profile.study_mode);
  const [preference, setPreference] = useState<Preference>(defaultPreference);
  const [groupStudyAgreementAccepted, setGroupStudyAgreementAccepted] = useState(profile.group_study_agreement_accepted ?? false);
  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [phoneDisplay, setPhoneDisplay] = useState(
    formatPhoneNumber(profile.phone ?? ""),
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // The grid saves changes directly, so reload availability whenever the form
  // is shown again (including Back/forward restores) instead of trusting the
  // server-rendered snapshot.
  const [slotIndices, setSlotIndices] = useState(availabilitySlotIndices);
  const draftKey = `profile-draft:${profile.user_id}`;

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    async function reloadAvailability() {
      const { data, error } = await supabase
        .from("availability")
        .select("time_slot(slot_index)")
        .eq("user_id", profile.user_id);
      if (cancelled || error) return;

      setSlotIndices(
        (data ?? []).flatMap((row) => {
          const slot = row.time_slot as unknown as { slot_index: number } | null;
          return slot ? [slot.slot_index] : [];
        }),
      );
    }

    function onVisible() {
      if (document.visibilityState === "visible") void reloadAvailability();
    }

    void reloadAvailability();
    window.addEventListener("pageshow", reloadAvailability);
    window.addEventListener("focus", reloadAvailability);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", reloadAvailability);
      window.removeEventListener("focus", reloadAvailability);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [profile.user_id]);

  // Restore unsaved edits saved before leaving to correct availability.
  useEffect(() => {
    const raw = sessionStorage.getItem(draftKey);
    if (!raw) return;
    sessionStorage.removeItem(draftKey);

    // Applied in a microtask because the draft only exists in the browser.
    queueMicrotask(() => {
      try {
        const draft = JSON.parse(raw);
        setStudyMode(draft.studyMode);
        setPreference(draft.preference);
        setGroupStudyAgreementAccepted(draft.groupStudyAgreementAccepted);
        setFullName(draft.fullName);
        setBio(draft.bio);
        setPhoneDisplay(draft.phoneDisplay);
      } catch {
        // Ignore an unreadable draft.
      }
    });
  }, [draftKey]);

  function saveDraft() {
    sessionStorage.setItem(
      draftKey,
      JSON.stringify({
        studyMode,
        preference,
        groupStudyAgreementAccepted,
        fullName,
        bio,
        phoneDisplay,
      }),
    );
  }

  const isIndependent = studyMode === "independent";
  const invalidAvailabilityCount = isIndependent
    ? 0
    : invalidSlotIndicesForPreference(slotIndices, preference).length;
  const isLockedToGroup = profile.hasAssignedGroup;

  const previewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile],
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const cleanPhone = phoneDisplay.replace(/\D/g, "");

    if (!fullName.trim()) {
      toast.error("Name is required.");
      return;
    }

    if (!preference) {
      toast.error("Please select a study preference.");
      return;
    }

    if (cleanPhone && cleanPhone.length !== 10) {
      toast.error("Phone number must be exactly 10 digits.");
      return;
    }

    if (studyMode === "group" && !groupStudyAgreementAccepted) {
      toast.error("You must accept the group study agreement to join a group.");
      return;
    }

    if (invalidAvailabilityCount > 0) {
      toast.error("Update or remove your invalid availability before saving.");
      return;
    }

    const safe = new FormData();
    safe.set("full_name", fullName.trim());
    safe.set("phone", cleanPhone);
    safe.set("preference", preference);
    safe.set("study_mode", studyMode);
    safe.set("bio", bio);
    safe.set("group_study_agreement_accepted", groupStudyAgreementAccepted ? "true" : "false");
    if (selectedFile) {
      safe.set("avatar", selectedFile);
    }

    startTransition(async () => {
      const res = await updateStudentProfile(safe);
      if (res.ok) {
        toast.success("Profile updated successfully.");
        setSelectedFile(null);
        setPhoneDisplay(formatPhoneNumber(cleanPhone));
        setStudyMode(res.updated.study_mode);
        setPreference(res.updated.preference);
        router.refresh();
      } else {
        toast.error(res.error ?? "Save failed.");
      }
    });
  }

  const avatarSrc = previewUrl || profile.profile_picture_url || "";
  const initials = getInitials(fullName, profile.email);
  const displayName = fullName.trim() || "Your name";

  return (
    <form onSubmit={onSubmit} className="w-full space-y-6 pb-28">
      {showCompletionNotice ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          Please complete your profile before using the rest of the site.
        </div>
      ) : null}

      {/* About you */}
      <Card>
        <CardHeader className="border-b [.border-b]:pb-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted text-lg font-semibold text-muted-foreground ring-4 ring-background">
              {avatarSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarSrc}
                  alt="Profile"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-semibold">
                {displayName}
              </div>
              <div className="truncate text-sm text-muted-foreground">
                {profile.email}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  id="avatar"
                  name="avatar"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (!file) return;
                    if (!file.type.startsWith("image/")) {
                      toast.error("Please choose an image file.");
                      return;
                    }
                    if (file.size > AVATAR_MAX_BYTES) {
                      toast.error("Image too large (max 3MB).");
                      return;
                    }
                    setSelectedFile(file);
                  }}
                />
                <Button
                  asChild
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                >
                  <label htmlFor="avatar" className="cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    {selectedFile ? "Change" : "Upload photo"}
                  </label>
                </Button>

                {selectedFile ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedFile(null)}
                      disabled={isPending}
                    >
                      Cancel
                    </Button>
                    <span className="max-w-[14rem] truncate text-xs text-muted-foreground">
                      {selectedFile.name} ·{" "}
                      {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    PNG, JPG, or WebP up to 3MB.
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="full_name">Full name</Label>
              <Input
                id="full_name"
                name="full_name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                disabled={isPending}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Phone number</Label>
              <Input
                id="phone"
                type="text"
                inputMode="numeric"
                value={phoneDisplay}
                onChange={(e) =>
                  setPhoneDisplay(formatPhoneNumber(e.target.value))
                }
                placeholder="123-456-7890"
                disabled={isPending}
              />
              <p className="text-xs text-muted-foreground">
                Fully optional. Share if you want to be contacted via phone for
                group communication.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="bio">Bio</Label>
              <span
                className={cn(
                  "text-xs tabular-nums text-muted-foreground",
                  bio.length > BIO_MAX - 25 &&
                    "text-amber-600 dark:text-amber-400",
                )}
              >
                {bio.length}/{BIO_MAX}
              </span>
            </div>
            <textarea
              id="bio"
              name="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
              maxLength={BIO_MAX}
              rows={4}
              placeholder="Tell other students a little about yourself."
              disabled={isPending}
              className={cn(
                "placeholder:text-muted-foreground border-input dark:bg-input/30 w-full min-w-0 rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50",
                "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
              )}
            />
          </div>
        </CardContent>
      </Card>

      {/* Study participation */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Study participation</CardTitle>
          <CardDescription>
            Choose whether you want to be placed into instructor-created groups.
            If you pick group study, tell us your meeting format.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {isLockedToGroup ? (
            <StatusCallout tone="warning">
              You&apos;re currently assigned to a group, so you can&apos;t
              switch to Independent Study. Reach out to your instructor to be
              removed first.
            </StatusCallout>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <ChoiceCard
              name="study_mode"
              value="group"
              checked={studyMode === "group"}
              onSelect={() => setStudyMode("group")}
              disabled={isPending}
              icon={<Users className="h-4 w-4" />}
              title="Group study"
              description="Eligible for matching. Sets availability and meeting format."
            />
            <ChoiceCard
              name="study_mode"
              value="independent"
              checked={studyMode === "independent"}
              onSelect={() => {
                setStudyMode("independent");
                setGroupStudyAgreementAccepted(false);
              }}
              disabled={isPending || isLockedToGroup}
              icon={<BookOpen className="h-4 w-4" />}
              title="Independent study"
              description="Study on your own. Removed from the grouping pool entirely."
            />
          </div>

          {isIndependent ? (
            <StatusCallout tone="info">
              Independent Study is active. You won&apos;t be matched into a
              group, and your availability page will stay informational.
            </StatusCallout>
          ) : (
            <div className="space-y-4">
              <div className="space-y-3">
                <div>
                  <Label>Meeting format preference</Label>
                  <p className="text-xs text-muted-foreground">
                    Choose how you prefer to meet with your study group.
                  </p>
               </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {PREFERENCE_OPTIONS.map((option) => (
                    <ChoiceCard
                      key={option.value}
                      name="preference"
                      value={option.value}
                      checked={preference === option.value}
                      onSelect={() => setPreference(option.value)}
                      disabled={isPending}
                      title={option.label}
                      description={option.description}
                      compact
                    />
                  ))}
                </div>
                {invalidAvailabilityCount > 0 ? (
                  <div role="alert">
                    <StatusCallout tone="warning">
                      {invalidAvailabilityCount} of your saved availability
                      {invalidAvailabilityCount === 1
                        ? " time is"
                        : " times are"}{" "}
                      outside the allowed range for this meeting preference
                      (Monday to Friday, 7:00 AM to 7:00 PM). Update or remove
                      {invalidAvailabilityCount === 1 ? " it" : " them"} on the{" "}
                      <Link
                        href={`/student/availability?preference=${preference}&studyMode=${studyMode}`}
                        onClick={(event) => {
                          if (
                            event.ctrlKey ||
                            event.metaKey ||
                            event.shiftKey ||
                            event.altKey
                          ) return;
                          saveDraft();
                        }}
                        className="font-medium underline"
                      >
                        Availability page
                      </Link>
                      , then come back to save. Your selections have not been
                      changed.
                      {selectedFile ? (
                        <>
                          {" "}Your pending profile photo is not preserved when
                          you leave this page; select it again when you return.
                        </>
                      ) : null}
                    </StatusCallout>
                  </div>
                ) : null}
              </div>

              <div className="rounded-lg border bg-muted/20 p-4">
                <div className="space-y-3 text-sm leading-6">
                  <h3 className="font-semibold">Group Study Agreement</h3>

                  <p className="text-muted-foreground">
                    By selecting Group study, you agree to participate respectfully,
                    communicate with your assigned group, make a good-faith effort to
                    attend scheduled study sessions fully prepared by going over the
                    material beforehand. Students who engage in disrespectful behavior
                    may be removed from group study at the discretion of the course faculty.
                  </p>

                  <label 
                    className="flex items-start gap-3 rounded-md border bg-background p-3"
                    style={{ cursor: "pointer" }}
                  >
                    <input
                      type="checkbox"
                      name="group_study_agreement_accepted"
                      checked={groupStudyAgreementAccepted}
                      disabled={isPending}
                      onChange={(e) => setGroupStudyAgreementAccepted(e.target.checked)}
                      className="mt-1"
                    />
                    <span className="mt-1">
                      I understand and agree to participate in group studying under these
                      expectations.
                    </span>
                  </label>
                </div>
              </div>
            </div>)}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Research Consent</CardTitle>
          <CardDescription>
            You can change your research participation consent status at any time.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <Link href="/consent">
            <Button type="button">
              Update Research Consent
            </Button>
          </Link>
        </CardContent>
      </Card>

      <div className="sticky bottom-0 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:mx-0 sm:rounded-lg sm:border">
        <div className="flex items-center justify-end gap-3">
          <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">
            Changes only save when you click save.
          </span>
          <Button
            type="submit"
            disabled={isPending || invalidAvailabilityCount > 0}
            size="sm"
          >
            {isPending ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function ChoiceCard({
  name,
  value,
  checked,
  onSelect,
  disabled,
  title,
  description,
  icon,
  compact,
}: {
  name: string;
  value: string;
  checked: boolean;
  onSelect: () => void;
  disabled?: boolean;
  title: string;
  description: string;
  icon?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <label
      className={cn(
        "group relative flex gap-3 rounded-lg border bg-background text-left transition-colors",
        compact ? "min-h-16 p-3" : "min-h-24 p-4",
        disabled
          ? "cursor-not-allowed opacity-60"
          : "cursor-pointer hover:bg-muted/40",
        checked
          ? "border-primary bg-primary/5 ring-1 ring-primary/30"
          : "border-input",
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
        disabled={disabled}
        className="peer sr-only"
      />
      <div
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          checked
            ? "border-primary bg-primary"
            : "border-muted-foreground/40 bg-background",
        )}
        aria-hidden
      >
        {checked ? (
          <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div
          className={cn(
            "flex items-center gap-1.5 font-semibold",
            compact ? "text-sm" : "text-sm",
          )}
        >
          {icon ? <span className="text-muted-foreground">{icon}</span> : null}
          {title}
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </label>
  );
}

function StatusCallout({
  tone,
  children,
}: {
  tone: "warning" | "info" | "muted";
  children: React.ReactNode;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm",
        tone === "warning" &&
          "border-amber-300 bg-amber-50/70 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200",
        tone === "info" &&
          "border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-200",
        tone === "muted" && "border-muted bg-muted/30 text-muted-foreground",
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
