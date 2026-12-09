export default function Icon({ name }) {
  return (
    <i
      aria-hidden="true"
      style={{ "--icon": `url(/assets/icons/${name}.svg)` }}
    />
  );
}
