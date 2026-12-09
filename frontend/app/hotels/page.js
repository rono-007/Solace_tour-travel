import EnquiryForm from "../../features/enquiries/enquiry-form";
export const metadata = {
  title: "Hotel enquiries | Solace",
  alternates: { canonical: "/hotels" },
};
export default function HotelsPage() {
  return (
    <main className="catalogue wrap service-page">
      <div>
        <h1>Find Your Place to Unwind</h1>
        <p className="lead">
          Tell us where you’re heading, who’s travelling and the kind of stay
          you have in mind.
        </p>
      </div>
      <EnquiryForm service="hotel" number={process.env.WHATSAPP_NUMBER || ""} />
    </main>
  );
}
