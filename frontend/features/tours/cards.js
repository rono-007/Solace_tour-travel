import Link from "next/link";
import Media from "../../components/media";
export default function Cards({ items, basePath, query = "" }) {
  return (
    <div className="cards">
      {items.map((item) => {
        const pillText = item.days
          ? `${item.days}D / ${item.nights ?? Math.max(0, item.days - 1)}N`
          : item.planCount > 1
            ? `${item.planCount} tours`
            : item.durations?.length === 1
              ? `${item.durations[0]}D / ${Math.max(0, item.durations[0] - 1)}N`
              : item.planCount === 1
                ? "1 tour"
                : "";
        return (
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
              {pillText && <span className="card-pill">{pillText}</span>}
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
        );
      })}
    </div>
  );
}
