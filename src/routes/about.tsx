import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ClipboardCheck,
  Clock,
  HelpCircle,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  Search,
  ShoppingBasket,
  Store,
  Truck,
  UserPlus,
  Wallet,
} from "lucide-react";
import { storefrontQuery } from "@/lib/storefront-query";
import { StoreShell, StoreLogo } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "Store Profile | De Silva Mini Mart — Paano Umorder" },
      {
        name: "description",
        content:
          "Kilalanin ang De Silva Mini Mart sa San Carlos City, Pangasinan, at alamin kung paano umorder online para sa store pickup, hakbang-hakbang.",
      },
      { property: "og:title", content: "Store Profile | De Silva Mini Mart" },
      {
        property: "og:description",
        content: "Paano umorder, pickup details, at contact info ng De Silva Mini Mart.",
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storefrontQuery),
  component: About,
});

const ORDER_STEPS = [
  {
    icon: Search,
    title: "Piliin ang mga bibilhin",
    text: "Mag-browse o mag-search ng products dito sa app, tapos i-tap ang + para ilagay sa basket mo. Makikita mo ang basket mo sa Cart tab sa ibaba.",
  },
  {
    icon: UserPlus,
    title: "Gumawa ng account o mag-sign in",
    text: "Kailangan naka-sign in ka bago mag-checkout. Gumawa ng account gamit ang mobile number o email mo at password — mabilis lang ito, isang beses lang.",
  },
  {
    icon: ClipboardCheck,
    title: "I-checkout ang order",
    text: "Sa checkout, ilagay ang pangalan at mobile number mo. Puwede ka ring maglagay ng note, halimbawa kung anong oras mo kukunin. I-tap ang “Place pickup order” para ma-reserve ang order mo. Pickup only muna tayo sa ngayon.",
  },
  {
    icon: PackageCheck,
    title: "Hintayin ang confirmation",
    text: "Pagkatapos mag-checkout, makakakuha ka ng order number. I-save ang tracking link na lalabas — doon mo makikita ang status ng order mo (pending, confirmed, preparing, hanggang ready). Hintayin munang maging ready bago pumunta sa tindahan.",
  },
  {
    icon: Store,
    title: "Kunin sa tindahan at magbayad sa counter",
    text: "Pumunta sa De Silva Mini Mart, ipakita ang order number mo sa counter, at doon ka magbabayad — cash, GCash, o card. I-check mo muna ang mga item bago umalis.",
  },
  {
    icon: ShoppingBasket,
    title: "I-track ang order mo kahit kailan",
    text: "Makikita mo ang lahat ng order mo sa Orders tab sa ibaba ng app, o sa tracking link na na-save mo. Doon mo rin malalaman kung ready na itong kunin.",
  },
];

const FAQS = [
  {
    icon: Truck,
    question: "May delivery ba?",
    answer:
      "Pickup only muna sa ngayon — dito sa tindahan mo kukunin ang order mo. Ginagawa pa namin ang delivery service at magiging available din ito soon.",
  },
  {
    icon: Clock,
    question: "Gaano katagal bago maging ready ang order?",
    answer:
      "Kadalasan, ready ang basket mo within the hour. I-check ang status sa Orders tab o sa tracking link mo, at hintaying maging “ready” bago pumunta. Ang mga naka-reserve na order ay hinahawakan namin hanggang matapos ang business day.",
  },
  {
    icon: Wallet,
    question: "Paano ang bayad?",
    answer:
      "Sa counter ka magbabayad pag kukunin mo na ang order — cash, GCash, o card. Wala kang babayaran dito sa app.",
  },
  {
    icon: Store,
    question: "May tindahan ako. May wholesale price ba?",
    answer:
      "Oo — may SAKADA wholesale account para sa mga may tindahan. Mag-sign in, pumunta sa Account, at mag-apply para sa SAKADA store account. Pag na-approve, automatic nang wholesale price ang lalabas sa iyo dito sa app.",
  },
];

function About() {
  const { data } = useSuspenseQuery(storefrontQuery);
  const settings = data.settings;
  const phone = settings?.phone?.trim();
  const email = settings?.email?.trim();
  const pickupInstructions = settings?.pickup_instructions?.trim();

  return (
    <StoreShell
      storeName={settings?.store_name}
      phone={settings?.phone}
      email={settings?.email}
      pickupInstructions={settings?.pickup_instructions}
    >
      <div className="mx-auto max-w-4xl px-4 py-12">
        {/* Store profile */}
        <div className="flex flex-col items-center text-center">
          <StoreLogo className="h-28 w-28" />
          <h1 className="mt-4 text-3xl font-700 text-primary">
            {settings?.store_name ?? "De Silva Mini Mart"}
          </h1>
          <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-4 text-leaf" />
            San Carlos City, Pangasinan
          </p>
          <p className="mt-3 max-w-xl text-muted-foreground">
            {settings?.description?.trim() ||
              "Ang mini mart ng barangay para sa araw-araw na pangangailangan ng bahay — bigas, de-lata, meryenda, inumin, at mga gamit sa bahay at personal care. Umorder online, kunin sa counter."}
          </p>
        </div>

        {/* Store details */}
        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6">
            <Store className="size-5 text-leaf" />
            <h2 className="mt-3 text-lg">Store pickup</h2>
            <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">
              {pickupInstructions ||
                "Hintayin muna ang confirmation namin bago pumunta sa tindahan. Dalhin ang order number mo pag kukunin mo na ang order, at sa counter ka magbabayad."}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6">
            <Clock className="size-5 text-leaf" />
            <h2 className="mt-3 text-lg">Preparation time</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Kadalasan, ready ang basket mo within the hour. I-check ang status ng order mo sa
              Orders tab o sa tracking link mo kahit kailan.
            </p>
          </div>
          {phone ? (
            <div className="rounded-2xl border border-border bg-card p-6">
              <Phone className="size-5 text-leaf" />
              <h2 className="mt-3 text-lg">Tawagan kami</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                <a href={`tel:${phone.replace(/[\s-]/g, "")}`} className="text-primary underline">
                  {phone}
                </a>
              </p>
            </div>
          ) : null}
          {email ? (
            <div className="rounded-2xl border border-border bg-card p-6">
              <Mail className="size-5 text-leaf" />
              <h2 className="mt-3 text-lg">I-email kami</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                <a href={`mailto:${email}`} className="text-primary underline">
                  {email}
                </a>
              </p>
            </div>
          ) : null}
        </div>

        {/* How to order */}
        <section className="mt-14">
          <h2 className="text-center text-2xl font-700 text-primary">Paano umorder</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted-foreground">
            Madali lang — anim na hakbang mula pagpili ng products hanggang pagkuha sa counter.
          </p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2">
            {ORDER_STEPS.map((step, index) => (
              <li key={step.title} className="rounded-2xl border border-border bg-card p-6">
                <div className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-700 text-primary-foreground">
                    {index + 1}
                  </span>
                  <step.icon className="size-5 text-leaf" />
                </div>
                <h3 className="mt-3 text-base font-700">{step.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* FAQ */}
        <section className="mt-14">
          <h2 className="flex items-center justify-center gap-2 text-center text-2xl font-700 text-primary">
            <HelpCircle className="size-6 text-leaf" />
            Mga madalas itanong
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {FAQS.map((faq) => (
              <div key={faq.question} className="rounded-2xl border border-border bg-card p-6">
                <faq.icon className="size-5 text-leaf" />
                <h3 className="mt-3 text-base font-700">{faq.question}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="rounded-full">
            <Link to="/shop" search={{ q: "", category: "", sort: "name" }}>
              Simulan ang pamimili
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="rounded-full">
            <Link to="/orders" search={{ order: "" }}>
              Mga order ko
            </Link>
          </Button>
        </div>
      </div>
    </StoreShell>
  );
}
