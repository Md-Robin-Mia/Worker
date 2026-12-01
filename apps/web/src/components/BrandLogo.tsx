interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = '' }: BrandLogoProps) {
  return (
    <img
      src="/newswork-glossy-logo.png"
      alt="NewsWork Manager"
      className={`block h-auto w-full object-contain ${className}`}
    />
  );
}
