import type { CSSProperties } from "react";
import {
  Anchor, Banknote, Bell, Bird, Bomb, Bug, Cat, Cherry, CircleDot, Citrus, Clover, Coffee, Coins, Crown,
  Diamond, Droplets, Egg, Eye, Feather, Fish, Flame, Flower2, Gem, Ghost, Hammer, Heart, Hexagon,
  KeyRound, Lamp, Landmark, Leaf, Moon, Mountain, Music, PawPrint, Rocket, ScrollText, Shell,
  Shield, Skull, Snowflake, Sparkles, Star, Sun, Sword, TreePalm, Trophy, VenetianMask, Wand2,
  Waves, Wind, Zap
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Anchor, Banknote, Bell, Bird, Bomb, Bug, Cat, Cherry, CircleDot, Citrus, Clover, Coffee, Coins, Crown,
  Diamond, Droplets, Egg, Eye, Feather, Fish, Flame, Flower2, Gem, Ghost, Hammer, Heart, Hexagon,
  KeyRound, Lamp, Landmark, Leaf, Moon, Mountain, Music, PawPrint, Rocket, ScrollText, Shell,
  Shield, Skull, Snowflake, Sparkles, Star, Sun, Sword, TreePalm, Trophy, VenetianMask, Wand2,
  Waves, Wind, Zap
};

export function GameGlyph({
  glyph, size = 24, className, style
}: {
  glyph?: string | null;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  if (glyph === "seven") {
    return <strong className={className ? `glyph-seven ${className}` : "glyph-seven"} style={{ fontSize: Math.round(size * 0.95), ...style }}>7</strong>;
  }
  const Icon = (glyph && ICONS[glyph]) || Sparkles;
  return <Icon size={size} className={className} style={style} />;
}
