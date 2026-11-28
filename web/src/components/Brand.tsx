import Link from "next/link";
export default function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Dhun home">
      <img className="brand-mark" src="/dhun-mark.svg" width="42" height="42" alt="" />
      dhun
    </Link>
  );
}
