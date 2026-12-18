/**
 * Build the finance-recognized receipt_data shape from a photo-service upload (#855).
 * Finance reads receipt_data.image_id / image_url / cloudfront_url (Receipts grid,
 * "On File", View Receipt); a bare { url } is not recognized. Mirrors finance's
 * PackPurchaseForm shape.
 */
export interface ReceiptData {
  image_id?: string;
  s3_key?: string;
  cloudfront_url?: string;
  file_name?: string;
  file_type?: string;
  file_size?: number;
}

export function receiptDataFrom(
  uploaded: { photo_id?: string; cloudfront_url?: string; s3_key?: string } | undefined,
  file: { name: string; type: string; size: number },
): ReceiptData {
  return {
    image_id: uploaded?.photo_id,
    s3_key: uploaded?.s3_key,
    cloudfront_url: uploaded?.cloudfront_url,
    file_name: file.name,
    file_type: file.type,
    file_size: file.size,
  };
}
