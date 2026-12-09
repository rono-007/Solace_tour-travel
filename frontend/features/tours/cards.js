import Link from "next/link";
import Media from "../../components/media";
export default function Cards({ items, basePath, query = "" }) {
  return (
    <div className="cards">
      {items.map((item) => (
        <Link
          className="card"
          key={item.slug}
          href={`${basePath}/${item.slug}${query}`}
        >
          <span className="photo">
            <Media
              image={item.coverImage}
              sizes="(max-width: 480px) 88vw, (max-width: 1050px) 44vw, 295px"
            />
          </span>
          <strong>
            {item.title || item.name}
            <b aria-hidden="true">↗</b>
          </strong>
          {item.days && (
            <p>
              {item.days} days · {item.nights} nights
            </p>
          )}
          <small>{item.summary}</small>
        </Link>
      ))}
    </div>
  );
}
