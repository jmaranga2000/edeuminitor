import Link from "next/link";
import type { ComponentProps, HTMLAttributes } from "react";

export function Card({ className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={["ui-card", className].filter(Boolean).join(" ")} {...props} />;
}

export function CardLink({ className = "", ...props }: ComponentProps<typeof Link>) {
  return <Link className={["ui-card", "ui-card-link", className].filter(Boolean).join(" ")} {...props} />;
}

export function CardHeader({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={["ui-card-header", className].filter(Boolean).join(" ")} {...props} />;
}

export function CardTitle({ className = "", ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={["ui-card-title", className].filter(Boolean).join(" ")} {...props} />;
}

export function CardDescription({ className = "", ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={["ui-card-description", className].filter(Boolean).join(" ")} {...props} />;
}

export function CardContent({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={["ui-card-content", className].filter(Boolean).join(" ")} {...props} />;
}

export function CardFooter({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={["ui-card-footer", className].filter(Boolean).join(" ")} {...props} />;
}
