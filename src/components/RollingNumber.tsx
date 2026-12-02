import React from "react";
import { useAnimatedNumber } from "../hooks/useAnimatedNumber";

interface RollingNumberProps {
  value: number;
  format: (n: number) => string;
  className?: string;
  powerSave?: boolean;
}

export const RollingNumber: React.FC<RollingNumberProps> = ({
  value,
  format,
  className = "",
  powerSave = false,
}) => {
  const animated = useAnimatedNumber(value, powerSave);
  return <span className={`font-mono-num ${className}`}>{format(animated)}</span>;
};
