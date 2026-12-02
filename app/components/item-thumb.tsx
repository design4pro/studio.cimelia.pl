import { PackageIcon } from "lucide-react";
import { cn } from "~/lib/utils";

export function ItemThumb({ imageKey, alt, className }: { imageKey: string | null; alt: string; className?: string }) {
  return (
    <div className={cn("flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted", className)}>
      {imageKey ? (
        <img src={`/images/${imageKey}`} alt={alt} loading="lazy" className="size-full object-cover" />
      ) : (
        <PackageIcon className="size-1/3 text-muted-foreground" />
      )}
    </div>
  );
}
