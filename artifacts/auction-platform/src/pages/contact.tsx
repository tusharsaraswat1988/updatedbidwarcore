import { useMemo, useState } from "react";
import { Mail, Phone, MessageCircle, Clock, Send } from "lucide-react";
import { PublicWebsiteLayout } from "@/components/public-website-layout";

type InquiryType = "demo" | "pricing" | "support" | "partnership" | "other";

type ContactFormState = {
  fullName: string;
  email: string;
  phone: string;
  inquiryType: InquiryType;
  subject: string;
  message: string;
  consent: boolean;
};

type SubmitResponse = {
  success?: boolean;
  referenceId?: string;
  message?: string;
  error?: string;
};

const INITIAL_FORM: ContactFormState = {
  fullName: "",
  email: "",
  phone: "",
  inquiryType: "demo",
  subject: "",
  message: "",
  consent: false,
};

export default function ContactPage() {
  const [form, setForm] = useState<ContactFormState>(INITIAL_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successState, setSuccessState] = useState<{ referenceId: string; message: string } | null>(null);

  const canSubmit = useMemo(() => {
    return (
      form.fullName.trim().length >= 2 &&
      form.email.trim().length > 0 &&
      form.subject.trim().length >= 3 &&
      form.message.trim().length >= 10 &&
      form.consent
    );
  }, [form]);

  function updateField<K extends keyof ContactFormState>(key: K, value: ContactFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessState(null);

    if (!canSubmit) {
      setErrorMessage("Please fill all required fields before submitting.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const data = (await response.json().catch(() => null)) as SubmitResponse | null;

      if (!response.ok || !data?.success || !data.referenceId) {
        setErrorMessage(data?.error ?? "Unable to submit your request. Please try again.");
        return;
      }

      setSuccessState({
        referenceId: data.referenceId,
        message: data.message ?? "Thanks! We received your request.",
      });
      setForm(INITIAL_FORM);
    } catch {
      setErrorMessage("Network issue while submitting. Please try again in a moment.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <PublicWebsiteLayout
      seo={{
        title: "Contact Us | BidWar - India's Live Sports Auction Platform",
        description:
          "Contact BidWar support team. Submit your query for demo, pricing, support, or partnership and get a response within 24 hours.",
        canonical: "https://bidwar.in/contact",
      }}
    >
      <div className="border-b border-slate-200 bg-white py-14 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-amber-900 mb-3">
            Get in touch
          </div>
          <h1 className="text-display-lg mb-3 text-slate-900">
            Contact Us
          </h1>
          <p className="text-slate-600 text-sm sm:text-base max-w-xl">
            Submit your requirement and our support team will connect with you quickly.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-14">
        <div className="grid md:grid-cols-2 gap-10 items-start">
          <div className="space-y-6">
            <h2 className="text-display-md text-slate-900">How we can help</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Use the form to request demo, pricing, setup help, or partnership discussion.
              We usually respond within 24 hours.
            </p>

            <div className="space-y-4">
              <a
                href="mailto:bidwarsupport@gmail.com"
                className="panel flex items-start gap-4 p-4 transition-colors hover:border-amber-500/60"
              >
                <div className="scoreboard-tile flex h-10 w-10 shrink-0 items-center justify-center">
                  <Mail className="w-4 h-4 text-amber-800" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">Support Email</p>
                  <p className="text-sm text-slate-900 font-semibold">bidwarsupport@gmail.com</p>
                </div>
              </a>

              <a
                href="https://wa.me/918707488250"
                target="_blank"
                rel="noopener noreferrer"
                className="panel flex items-start gap-4 p-4 transition-colors hover:border-emerald-500/60"
              >
                <div className="scoreboard-tile flex h-10 w-10 shrink-0 items-center justify-center">
                  <MessageCircle className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">WhatsApp / Phone</p>
                  <p className="text-sm text-slate-900 font-semibold">+91 8707488250</p>
                </div>
              </a>
            </div>

            <div className="flex items-center gap-2.5 text-xs text-slate-600">
              <Clock className="w-4 h-4 text-emerald-700 flex-shrink-0" aria-hidden="true" />
              Typical response time: within 24 hours.
            </div>
          </div>

          <div className="space-y-6">
            <h2 className="text-display-md text-slate-900">Send us your query</h2>

            <form onSubmit={handleSubmit} className="panel p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3.5">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-slate-700">Full Name *</span>
                  <input
                    value={form.fullName}
                    onChange={(e) => updateField("fullName", e.target.value)}
                    className="min-h-11 w-full px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 outline-none focus:border-amber-500"
                    placeholder="Enter your name"
                    required
                  />
                </label>
                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-slate-700">Email *</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    className="min-h-11 w-full px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 outline-none focus:border-amber-500"
                    placeholder="you@example.com"
                    required
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-slate-700">Phone (optional)</span>
                  <input
                    value={form.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    className="min-h-11 w-full px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 outline-none focus:border-amber-500"
                    placeholder="+91"
                  />
                </label>
                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold text-slate-700">Inquiry Type *</span>
                  <select
                    value={form.inquiryType}
                    onChange={(e) => updateField("inquiryType", e.target.value as InquiryType)}
                    className="min-h-11 w-full px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 outline-none focus:border-amber-500"
                  >
                    <option value="demo">Demo Request</option>
                    <option value="pricing">Pricing</option>
                    <option value="support">Support</option>
                    <option value="partnership">Partnership</option>
                    <option value="other">Other</option>
                  </select>
                </label>
              </div>

              <label className="space-y-1.5 block">
                <span className="text-xs font-semibold text-slate-700">Subject *</span>
                <input
                  value={form.subject}
                  onChange={(e) => updateField("subject", e.target.value)}
                  className="min-h-11 w-full px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 outline-none focus:border-amber-500"
                  placeholder="How can we help?"
                  required
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-semibold text-slate-700">Message *</span>
                <textarea
                  value={form.message}
                  onChange={(e) => updateField("message", e.target.value)}
                  className="w-full min-h-[120px] px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 outline-none focus:border-amber-500"
                  placeholder="Share your requirement in detail."
                  required
                />
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.consent}
                  onChange={(e) => updateField("consent", e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-amber-500"
                />
                I agree to be contacted by BidWar support regarding this query.
              </label>

              {errorMessage && (
                <p role="alert" className="text-xs font-medium text-red-800 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                  {errorMessage}
                </p>
              )}

              {successState && (
                <p role="status" className="text-xs font-medium text-emerald-900 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                  {successState.message} Reference ID: <span className="font-semibold">{successState.referenceId}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !canSubmit}
                className="gold-button gold-button-hover min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                {isSubmitting ? "Submitting..." : "Submit Request"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </PublicWebsiteLayout>
  );
}
