import { Actions } from "./actions";

export function CallToAction() {
  return (
    <section className="flex flex-col items-center gap-10 py-24 text-center sm:py-40">
      <h2 className="text-4xl leading-[1.05] font-heading tracking-[-0.05em] text-balance sm:text-6xl">
        See how it feels <br /> to reply together.
      </h2>
      <Actions />
    </section>
  );
}
