import Link from "next/link";
import { Eyebrow } from "@/components/ui/eyebrow";
import { ImportTranscriptForm } from "@/components/import/import-transcript-form";

export default function ImportPage() {
  return (
    <main className="mx-auto max-w-[820px] px-6 py-12">
      <header className="flex items-center justify-between">
        <Link href="/" className="no-underline">
          <Eyebrow>DeepInterview</Eyebrow>
        </Link>
        <Link href="/setup" className="text-[13px] text-muted hover:text-ink">
          Start a live interview
        </Link>
      </header>
      <ImportTranscriptForm />
    </main>
  );
}
