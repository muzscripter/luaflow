import type { Metadata } from 'next';
import { ContactForm } from './contact-form';

export const metadata: Metadata = {
  title: 'Contact',
  description:
    'Questions, partnerships or early access for your studio. Write to the LuaFlow team.',
};

const DETAILS = [
  ['Studios and partnerships', 'Bringing a team or several games onto LuaFlow.'],
  ['Early access', 'Questions about what works today and what is next.'],
  ['Security', 'Reports about LuaFlow itself. Please include steps to reproduce.'],
];

export default function ContactPage() {
  return (
    <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
      <div>
        <p className="t-eyebrow">Contact</p>
        <h1 className="t-h2 mt-3">Talk to the team.</h1>
        <p className="t-lead mt-4 max-w-md">
          Tell us about your studio and your game. A person reads every message and replies by
          email, usually within two working days.
        </p>
        <dl className="mt-10 divide-y divide-line border-y border-line">
          {DETAILS.map(([title, body]) => (
            <div key={title} className="py-4">
              <dt className="text-sm text-fg">{title}</dt>
              <dd className="mt-1 text-sm text-fg-3">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ContactForm />
    </div>
  );
}
