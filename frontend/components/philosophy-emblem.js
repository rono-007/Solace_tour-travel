import SolaceEmblem from "./solace-emblem";

/**
 * Circular crest emblem wrapper for the Why Solace value cards.
 */
export default function PhilosophyEmblem({ variant }) {
  return (
    <span className="philosophy-emblem" aria-hidden="true">
      <SolaceEmblem variant={variant} />
    </span>
  );
}
