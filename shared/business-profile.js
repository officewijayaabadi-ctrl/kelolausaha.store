export function shapeBusinessProfile({ name, address, phone, logoUrl, qrisUrl, spkBannerUrl }) {
  return {
    name,
    address,
    phone,
    logoUrl: logoUrl ?? '',
    qrisUrl: qrisUrl ?? '',
    spkBannerUrl: spkBannerUrl ?? '',
  };
}
