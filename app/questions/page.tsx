import { meta } from "@/components/landing/meta";
import { Questions } from "@/components/landing/questions";
import { Site } from "@/components/landing/site";
import s from "@/components/landing/landing.module.css";

export const metadata = meta("/questions", "Questions | Tagit", "What it costs, whether your phone will work, and what happens if a tag or card is lost.");

export default function QuestionsPage() {
  return (
    <Site room="emerald" here="/questions">
      <section className={s.plainTop}>
        <h1>Questions and answers</h1>
        <p>
          If yours is not here, write to <a href="mailto:business@tagitlux.com">business@tagitlux.com</a>.
        </p>
      </section>
      <Questions title="For everyone" ask={["download", "phone", "kinds", "lost"]} />
      <Questions title="For buyers and owners" ask={["cost", "bought", "name", "pass", "shut"]} />
      <Questions title="For makers" ask={["join", "long", "old"]} />
    </Site>
  );
}
