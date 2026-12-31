import { PRIVATE_NAMES } from "./private-names";
import s from "./landing.module.css";

export const QUESTIONS = {
  download: ["Do I have to download anything?", "No. Hold your phone to the tag, or lay the card on your phone, and the page opens by itself."],
  phone: ["Will my phone work?", "iPhones from 2018 onwards do, and so do most Android phones."],
  cost: ["What does it cost?", "Nothing, if you own a piece or are thinking of buying one. Makers pay for the pieces they make."],
  lost: ["What if the tag or card is lost?", "The story is not lost with it. We keep the record, so write to the maker or to us."],
  old: ["Can something old have a page?", "Yes. A dealer or a gallery can put it on record, along with what is known about its past."],
  kinds: ["What can have a page?", "Art, jewellery, watches, clothing, shoes, bags, furniture, books, wine, antiques. If it has a history worth knowing, it can have a page."],
  name: ["Will everyone see my name?", PRIVATE_NAMES ? "Only if you want them to. You can have the page say “Private owner” and change your mind later." : "Yes. Anyone who opens the page can see the names of its owners."],
  pass: ["How do I pass a piece on?", "Open its page and say who it is going to. They accept once they have it, and their name goes on after yours."],
  bought: ["I bought a piece. How do I get my name on it?", "Open its page and add yourself as the owner. We email you a code to make sure it is you, and the maker is asked to confirm it."],
  shut: ["What if the page does not open?", "Try again with your screen on and unlocked. If it still does not open, ask the maker about the piece before you pay for it."],
  join: ["How do I join as a maker?", "Apply, and tell us what you make. We check who you are before you can add anything, and we reply within 24 hours."],
  long: ["How long do tags and cards take?", "5 to 10 working days once your order is paid for, and longer if anything holds it up."],
} satisfies Record<string, [string, string]>;

export type Question = keyof typeof QUESTIONS;

export function Questions({ title = "Questions", ask }: { title?: string; ask: Question[] }) {
  return (
    <section className={s.questions}>
      <h2 className={s.big}>{title}</h2>
      <dl>
        {ask.map((key) => (
          <div key={key}>
            <dt>{QUESTIONS[key][0]}</dt>
            <dd>{QUESTIONS[key][1]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
