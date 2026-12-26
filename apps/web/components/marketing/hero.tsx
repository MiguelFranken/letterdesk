import { Actions } from "./actions";

export function Hero() {
  return (
    <section className="pt-14 pb-14 sm:pt-20 sm:pb-20">
      <h1 className="max-w-4xl text-hero text-balance">
        A shared inbox for email and Instagram messages
      </h1>
      <p className="mt-5 max-w-xl text-reading text-pretty text-body sm:text-subtitle sm:font-normal">
        See which customers still need a reply. Leave private notes for your
        team and review AI drafts before you send.
      </p>
      <div className="mt-7">
        <Actions />
      </div>
    </section>
  );
}
