import React, { useState, useRef } from 'react';

interface Card3DTiltProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  scale?: number;
  depth?: number;
  style?: React.CSSProperties;
}

/**
 * Minimal Pop-Up Card component with subtle hover lift effect.
 * Replaces aggressive 3D tilt/sliding with a refined, clean pop-up elevation.
 */
export function Card3DTilt({
  children,
  className = '',
  scale = 1.015,
  style = {},
}: Card3DTiltProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [glareStyle, setGlareStyle] = useState<{ opacity: number; x: number; y: number }>({
    opacity: 0,
    x: 50,
    y: 50,
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    setGlareStyle({
      opacity: 0.15,
      x: (mouseX / rect.width) * 100,
      y: (mouseY / rect.height) * 100,
    });
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setGlareStyle({ opacity: 0, x: 50, y: 50 });
  };

  return (
    <div className={`card-3d-wrapper ${className}`} style={style}>
      <div
        ref={cardRef}
        className="card-3d-body"
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: isHovered ? `translateY(-6px) scale(${scale})` : 'translateY(0px) scale(1)',
          transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease, border-color 0.3s ease',
        }}
      >
        {children}
        {/* Subtle Light Reflection Effect */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            pointerEvents: 'none',
            background: `radial-gradient(circle at ${glareStyle.x}% ${glareStyle.y}%, rgba(255, 255, 255, 0.25) 0%, transparent 60%)`,
            opacity: glareStyle.opacity,
            transition: 'opacity 0.3s ease',
            zIndex: 10,
          }}
        />
      </div>
    </div>
  );
}

interface ParallaxScroll3DProps {
  children: React.ReactNode;
  speed?: number;
  depthFactor?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Minimal Container wrapper that renders clean static layout with subtle pop-up entry.
 * Eliminates aggressive page rotation and sliding movement on scroll.
 */
export function ParallaxScroll3D({
  children,
  className = '',
  style = {},
}: ParallaxScroll3DProps) {
  return (
    <div
      className={`animate-fade-in ${className}`}
      style={{
        position: 'relative',
        ...style,
      }}
    >
      {children}
    </div>
  );
}
