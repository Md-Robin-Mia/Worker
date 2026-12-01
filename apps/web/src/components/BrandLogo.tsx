interface BrandLogoProps {
  inverse?: boolean;
  className?: string;
}

export function BrandLogo({ inverse = false, className = '' }: BrandLogoProps) {
  return (
    <img
      src={inverse ? '/newswork-logo-white.svg' : '/newswork-logo-dark.svg'}
      alt="NewsWork Manager"
      className={`block h-auto w-full object-contain ${className}`}
    />
  );
}
