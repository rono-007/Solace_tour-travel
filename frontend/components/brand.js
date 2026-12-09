import Link from "next/link";
import Icon from "./icon";
export default function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Solace Tours and Travels home">
      <Icon name="mountain-snow" />
      <span>
        Solace<small>TOURS &amp; TRAVELS</small>
      </span>
    </Link>
  );
}
