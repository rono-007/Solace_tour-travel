import EnquiryForm from "../../features/enquiries/enquiry-form";
export const metadata = {
  title: "Flight enquiries | Solace",
  alternates: { canonical: "/flights" },
};
export default function FlightsPage() {
  return (
    <main className="catalogue wrap service-page">
      <div>
        <h1>Flights for Your Next Journey</h1>
        <p className="lead">
          Share your route, dates and cabin preferences. Ask Solace for options
          that suit your plans.
        </p>
      </div>
      <EnquiryForm
        service="flight"
        number={process.env.WHATSAPP_NUMBER || ""}
      />
    </main>
  );
}
