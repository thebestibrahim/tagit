import { Site } from "./site";
import s from "./landing.module.css";

const anchor = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Privacy and terms: a list of what is on the page, and the words. */
export function Legal({ title, updated, sections }: { title: string; updated: string; sections: { title: string; body: string }[] }) {
  return (
    <Site room="emerald" closing={false}>
      <section className={s.plainTop}>
        <h1>{title}</h1>
        <p>Last updated {updated}</p>
      </section>
      <div className={s.legal}>
        <nav aria-label="On this page">
          {sections.map((section) => (
            <a key={section.title} href={`#${anchor(section.title)}`}>{section.title}</a>
          ))}
        </nav>
        <div className={s.clauses}>
          {sections.map((section) => (
            <section key={section.title} id={anchor(section.title)}>
              <h2>{section.title}</h2>
              {section.body.split("\n\n").map((para) => (
                <p key={para}>{para}</p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </Site>
  );
}
