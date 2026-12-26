import { Actions } from "./actions";

export function CallToAction() {
  return (
    <section className="flex flex-col items-center gap-10 py-24 text-center sm:py-40">
      <h2 className="text-hero text-balance">
        See how it feels <br /> to reply together.
      </h2>
      <Actions />
    </section>
  );
}
