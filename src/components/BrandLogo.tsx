interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 28, className }: BrandLogoProps) {
  return (
    <img
      src="/pwa-192x192.png"
      width={size}
      height={size}
      className={className}
      alt=""
      aria-hidden="true"
    />
  );
}
