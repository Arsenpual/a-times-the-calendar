import React from "react";

const base = `${import.meta.env.BASE_URL}logo/`;

export default function BrandWordmark({ className = "", textOnly = false, monochrome = false }) {
  const folder = monochrome ? "times-mono" : "times-original";
  const suffix = textOnly ? "-text" : "";
  return (
    <span className={`brand-wordmark ${className}`} role="img" aria-label="T.i.M.E.S.">
      <img className="brand-wordmark-light" src={`${base}${folder}/times-wordmark${suffix}.svg`} alt="" aria-hidden="true" width="640" height="220" />
      <img className="brand-wordmark-dark" src={`${base}${folder}/times-wordmark-dark${suffix}.svg`} alt="" aria-hidden="true" width="640" height="220" />
    </span>
  );
}
