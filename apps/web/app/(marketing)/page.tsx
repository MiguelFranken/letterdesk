import { CallToAction } from "@/components/marketing/call-to-action";
import { Developers } from "@/components/marketing/developers";
import { DraftExample } from "@/components/marketing/draft-example";
import { Footer } from "@/components/marketing/footer";
import { Header } from "@/components/marketing/header";
import { Hero } from "@/components/marketing/hero";
import { InboxPreview } from "@/components/marketing/inbox-preview";
import { heading, width } from "@/components/marketing/styles";
import { Workflow } from "@/components/marketing/workflow";
import { publicRobots } from "@/lib/site";

export const metadata = {
  robots: publicRobots,
  title: "Letterdesk · Shared inbox for email and Instagram",
  description:
    "Reply to email and Instagram messages in one shared inbox. See who needs a reply, leave private notes for teammates and review AI drafts.",
};

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className={width}>
        <Hero />
        <div id="product" className="relative isolate scroll-mt-28">
          <div
            aria-hidden
            className="absolute inset-x-7 -top-4 -z-10 h-12 rounded-t-2xl border bg-background opacity-50"
          />
          <div
            aria-hidden
            className="absolute inset-x-3 -top-2 -z-10 h-12 rounded-t-2xl border bg-panel"
          />
          <InboxPreview />
        </div>
        <Workflow />
        <section id="drafting" className="scroll-mt-28">
          <h2 className={heading}>Review the draft before you send</h2>
          <p className="mt-4 max-w-xl text-reading text-body">
            Start with an AI draft or write your own reply. You choose the
            wording your customer sees.
          </p>
          <DraftExample />
        </section>
        <Developers />
        <CallToAction />
      </main>
      <Footer />
    </div>
  );
}
