import React, { useRef, useEffect, useState } from 'react';
import './XRayPhone.css';

export const XRayPhone: React.FC = () => {
  const phoneRef = useRef<HTMLDivElement>(null);
  const scannerRef = useRef<HTMLDivElement>(null);
  const interiorRef = useRef<HTMLDivElement>(null);

  const [isHovering, setIsHovering] = useState(false);
  const targetY = useRef<number>(0);
  const scannerY = useRef<number>(0);

  useEffect(() => {
    let animationFrameId: number;
    const REVEAL_HEIGHT = 100;
    const SCANNER_THICKNESS = 100;

    const tick = (now: number) => {
      if (!phoneRef.current || !scannerRef.current || !interiorRef.current) {
        animationFrameId = requestAnimationFrame(tick);
        return;
      }

      const H = phoneRef.current.offsetHeight;
      if (H < 10) {
        animationFrameId = requestAnimationFrame(tick);
        return;
      }

      if (isHovering) {
        // Smooth follow toward mouse target
        scannerY.current += (targetY.current - scannerY.current) * 0.15;
      } else {
        // Smooth sine wave animation for auto mode, starting from top using -cos
        const sweepRange = H - 20;
        scannerY.current = (H / 2) - Math.cos(now * 0.0008) * (sweepRange / 2);
        targetY.current = scannerY.current;
      }

      // Clamp scanner within bounds
      scannerY.current = Math.max(0, Math.min(H, scannerY.current));

      // Position scanner line
      const offsetY = scannerY.current - SCANNER_THICKNESS / 2;
      scannerRef.current.style.transform = `translate3d(0, ${offsetY}px, 0)`;

      // Update clip-path to reveal interior strip
      const halfReveal = REVEAL_HEIGHT / 2;
      const topClip = Math.max(0, scannerY.current - halfReveal);
      const bottomClip = Math.max(0, H - scannerY.current - halfReveal);
      const clipVal = `inset(${topClip}px 0 ${bottomClip}px 0)`;
      
      interiorRef.current.style.clipPath = clipVal;
      (interiorRef.current.style as any).webkitClipPath = clipVal;

      animationFrameId = requestAnimationFrame(tick);
    };

    animationFrameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isHovering]);

  const handleMouseMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!phoneRef.current) return;
    const rect = phoneRef.current.getBoundingClientRect();
    let clientY;
    if ('touches' in e) {
      clientY = e.touches[0].clientY;
    } else {
      clientY = (e as React.MouseEvent).clientY;
    }
    targetY.current = clientY - rect.top;
    if (!isHovering) setIsHovering(true);
  };

  const handleMouseLeave = () => {
    setIsHovering(false);
    targetY.current = scannerY.current;
  };

  return (
    <div className="xray-wrapper w-full flex justify-center py-8">
      <main className="xray-stage">
        <div className="xray-blueprint-frame">
          <div className="xray-corner tl"></div><div className="xray-corner tr"></div>
          <div className="xray-corner bl"></div><div className="xray-corner br"></div>
          
          <div 
            className="xray-phone-container" 
            id="phone"
            ref={phoneRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onTouchMove={handleMouseMove}
            onTouchEnd={handleMouseLeave}
          >
            {/* ============ EXTERIOR LAYER ============ */}
            <svg className="xray-exterior-layer" viewBox="0 0 300 620" preserveAspectRatio="xMidYMid meet" shapeRendering="geometricPrecision" xmlns="http://www.w3.org/2000/svg">
              <rect x="8" y="8" width="284" height="604" rx="44" ry="44" fill="var(--color-surface)" stroke="none"/>
              <g stroke="var(--xray-line)" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="8" width="284" height="604" rx="44" ry="44" strokeWidth="1"/>
                <rect x="11" y="11" width="278" height="598" rx="41" ry="41" strokeWidth="0.5" strokeDasharray="4 2"/>
                <rect x="14" y="14" width="272" height="592" rx="38" ry="38" strokeWidth="0.5"/>
                
                {/* Dynamic Island Exterior */}
                <rect x="104" y="28" width="92" height="27" rx="13.5" ry="13.5" strokeWidth="1"/>
                <circle cx="124" cy="41.5" r="3.5" strokeWidth="0.5"/>
                <circle cx="124" cy="41.5" r="1.5" fill="var(--xray-line)" stroke="none"/>
                <circle cx="178" cy="41.5" r="3" strokeWidth="0.5"/>
                <rect x="140" y="38" width="20" height="2" rx="1" strokeWidth="0.5"/>
                
                {/* Side buttons */}
                <rect x="3" y="118" width="5" height="22" strokeWidth="0.5"/>
                <rect x="3" y="158" width="5" height="34" strokeWidth="0.5"/>
                <rect x="3" y="200" width="5" height="34" strokeWidth="0.5"/>
                <rect x="292" y="160" width="5" height="44" strokeWidth="0.5"/>
                
                {/* Bottom speaker holes + USB-C */}
                <g strokeWidth="0.5">
                  <rect x="54" y="607" width="2" height="2"/><rect x="62" y="607" width="2" height="2"/>
                  <rect x="70" y="607" width="2" height="2"/><rect x="78" y="607" width="2" height="2"/>
                  <rect x="86" y="607" width="2" height="2"/>
                  <rect x="212" y="607" width="2" height="2"/><rect x="220" y="607" width="2" height="2"/>
                  <rect x="228" y="607" width="2" height="2"/><rect x="236" y="607" width="2" height="2"/>
                  <rect x="244" y="607" width="2" height="2"/>
                  <rect x="130" y="604" width="40" height="8" strokeWidth="0.5"/>
                  <rect x="133" y="606" width="34" height="4" strokeWidth="0.5" strokeDasharray="2 2"/>
                </g>
                
              </g>
            </svg>

            {/* ============ INTERIOR LAYER (X-Ray) ============ */}
            <div className="xray-interior-wrapper" id="interior" ref={interiorRef}>
              <svg className="xray-interior-layer" viewBox="0 0 300 620" preserveAspectRatio="xMidYMid meet" shapeRendering="geometricPrecision" xmlns="http://www.w3.org/2000/svg">
                <g stroke="var(--xray-line)" fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {/* Frame outline (dashed) */}
                  <rect x="8" y="8" width="284" height="604" rx="44" ry="44" strokeWidth="0.5" strokeDasharray="2 4"/>

                  {/* Dynamic Island Internals (Face ID) */}
                  <g>
                    <rect x="100" y="26" width="100" height="31" fill="var(--color-surface)" stroke="none" />
                    <rect x="104" y="28" width="92" height="27" fill="none" stroke="var(--xray-line)" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <circle cx="118" cy="41.5" r="5" fill="none" stroke="var(--xray-line)" strokeWidth="0.5"/>
                    <rect x="116.5" y="40" width="3" height="3" fill="var(--xray-line)" stroke="none"/>
                    <rect x="142" y="37.5" width="8" height="8" fill="none" stroke="var(--xray-line)" strokeWidth="0.5"/>
                    <circle cx="178" cy="41.5" r="6" fill="none" stroke="var(--xray-line)" strokeWidth="0.5"/>
                    <rect x="176.5" y="40" width="3" height="3" fill="var(--xray-line)" stroke="none"/>
                  </g>

                  {/* Camera module (Right side) */}
                  <g>
                    <path d="M 145 40 L 165 30 L 275 30 L 280 40 L 280 175 L 265 185 L 155 185 L 140 170 Z" strokeWidth="1"/>
                    <circle cx="235" cy="65" r="24" strokeWidth="1"/>
                    <circle cx="235" cy="65" r="16" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <circle cx="235" cy="140" r="24" strokeWidth="1"/>
                    <circle cx="235" cy="140" r="16" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <circle cx="175" cy="95" r="20" strokeWidth="1"/>
                    <circle cx="175" cy="95" r="12" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <rect x="155" y="130" width="30" height="35" strokeWidth="1"/>
                    <rect x="160" y="135" width="20" height="25" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <rect x="140" y="130" width="10" height="35" strokeWidth="0.5"/>
                    <rect x="165" y="35" width="25" height="15" strokeWidth="0.5"/>
                    <circle cx="150" cy="45" r="4" strokeWidth="0.5"/>
                  </g>

                  {/* Logic board (Left side) */}
                  <g>
                    <path d="M 18 35 L 135 35 L 135 170 L 115 170 L 115 390 L 18 390 Z" strokeWidth="1"/>
                    <rect x="25" y="45" width="100" height="50" strokeWidth="0.5"/>
                    <rect x="25" y="105" width="100" height="70" strokeWidth="0.5"/>
                    <rect x="25" y="185" width="80" height="110" strokeWidth="0.5"/>
                    <text x="65" y="245" fontFamily="'Space Mono', monospace" fontSize="12" fill="var(--xray-line)" stroke="none" textAnchor="middle" fontWeight="700">A17 PRO</text>
                    <rect x="25" y="305" width="80" height="75" strokeWidth="0.5"/>
                    <rect x="110" y="180" width="15" height="45" strokeWidth="0.5"/>
                    <rect x="110" y="240" width="15" height="40" strokeWidth="0.5"/>
                    <path d="M 18 220 L 5 220 L 5 250 L 18 250" strokeWidth="1"/>
                    <rect x="2" y="225" width="8" height="20" strokeWidth="1"/>
                  </g>

                  {/* L-Shaped Battery */}
                  <g>
                    <path d="M 125 195 L 285 195 L 285 530 L 20 530 L 20 395 L 125 395 Z" strokeWidth="1"/>
                    <path d="M 130 200 L 275 200 L 275 520 L 30 520 L 30 405 L 130 405 Z" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <g fill="var(--xray-line)" fontFamily="-apple-system, system-ui, sans-serif" fontSize="5.5" letterSpacing="0.2">
                      <path transform="translate(45, 422) scale(0.8)" d="M15.115,10.603c-0.02-3.146,2.56-4.664,2.678-4.739c-1.468-2.152-3.754-2.464-4.564-2.502 c-1.936-0.198-3.784,1.144-4.773,1.144c-0.988,0-2.521-1.121-4.116-1.088c-2.072,0.033-3.987,1.206-5.06,3.084 c-2.164,3.766-0.551,9.336,1.558,12.392c1.034,1.5,2.261,3.176,3.874,3.116c1.556-0.062,2.15-1.009,4.02-1.009 c1.868,0,2.423,1.009,4.039,0.978c1.674-0.032,2.74-1.533,3.756-3.033c1.176-1.724,1.66-3.393,1.681-3.48 C18.257,15.421,15.137,14.225,15.115,10.603 M11.977,2.839c0.858-1.041,1.436-2.493,1.278-3.948 C11.996-1.143,10.742-0.007,9.866,1.036C9.083,1.961,8.388,3.435,8.566,4.863C9.946,4.969,11.12,4.08,11.977,2.839" />
                      <text x="45" y="465" fontWeight="600">Rechargeable Li-ion Battery</text>
                      <text x="145" y="465">Model A3121</text>
                      <path d="M 48 472 L 51.5 478 L 44.5 478 Z" fill="none" stroke="var(--xray-line)" strokeWidth="0.6" strokeLinejoin="round"/>
                      <text x="48" y="477.5" fontSize="4.5" fontWeight="bold" textAnchor="middle">!</text>
                      <text x="54" y="478" fontWeight="600">WARNING / AVERTISSEMENT</text>
                      <text x="145" y="478">Trained Technician Serviceable Only.</text>
                      <text x="45" y="490">Potential for fire or burning. Do not disassemble, crush, puncture,</text>
                      <text x="45" y="500">heat, or burn.</text>
                    </g>
                  </g>

                  {/* Bottom Components (Taptic Engine, Port, Speaker) */}
                  <g>
                    <rect x="25" y="540" width="105" height="35" strokeWidth="1"/>
                    <rect x="28" y="543" width="99" height="29" strokeWidth="0.5" strokeDasharray="2 2"/>
                    <text x="77" y="561" fontFamily="'Space Mono', monospace" fontSize="8" fill="var(--xray-line)" stroke="none" textAnchor="middle">TAPTIC ENGINE</text>
                    <rect x="135" y="545" width="30" height="25" strokeWidth="1"/>
                    <rect x="170" y="540" width="110" height="35" strokeWidth="1"/>
                    <rect x="173" y="543" width="104" height="29" strokeWidth="0.5" strokeDasharray="2 2"/>
                  </g>
                </g>
              </svg>
            </div>

            {/* Scanner UI */}
            <div className="xray-scanner-ui" id="scanner" ref={scannerRef}>
              <div className="xray-scanner-glow"></div>
              <div className="xray-scanner-origin left"></div>
              <div className="xray-scanner-origin right"></div>
            </div>

          </div>
        </div>
      </main>
    </div>
  );
};
