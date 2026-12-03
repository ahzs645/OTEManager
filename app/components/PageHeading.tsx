import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

type BackControlProps = { label: string } & (
  | { to: "/authors" | "/publications" | "/utilities" }
  | { onClick: () => void }
);

export function PageBack(props: BackControlProps) {
  const attributes = {
    className: "btn btn-ghost page-back",
    "aria-label": props.label,
    title: props.label,
  };
  const icon = <ArrowLeft className="w-4 h-4" aria-hidden="true" />;

  return "to" in props ? (
    <Link to={props.to} activeOptions={{ exact: true }} {...attributes}>
      {icon}
    </Link>
  ) : (
    <button type="button" onClick={props.onClick} {...attributes}>
      {icon}
    </button>
  );
}

export function PageHeading({
  back,
  title,
  description,
}: {
  back: BackControlProps;
  title: string;
  description?: ReactNode;
}) {
  return (
    <header className="page-header page-heading-row">
      <PageBack {...back} />
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-subtitle">{description}</p>}
      </div>
    </header>
  );
}
