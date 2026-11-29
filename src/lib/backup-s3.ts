// The S3 client the backup destination and its connection test share (1.24.0).
// Pure: no settings, no I/O.
//
// Google Cloud Storage works as an S3-compatible destination through its XML
// API with an HMAC key (Cloud Storage → Settings → Interoperability): the
// endpoint https://storage.googleapis.com, path-style addressing, region
// "auto". Two things differ from AWS:
//
//   - Checksums. AWS SDK for JavaScript v3 (from 3.729) adds a CRC32 to every
//     upload by default, sent as an aws-chunked body with a trailing
//     x-amz-checksum-crc32 header. Cloud Storage's XML API doesn't take
//     aws-chunked bodies or trailers and refuses the upload. For a Cloud
//     Storage endpoint the client sends checksums only where an operation
//     requires one (requestChecksumCalculation / responseChecksumValidation
//     "WHEN_REQUIRED"), which is how every S3 client before 2025 behaved.
//     Every other endpoint (AWS, R2, MinIO) keeps the SDK's default, so
//     nothing changes for them.
//   - Region. Cloud Storage signs with any region and documents "auto";
//     the form fills it in with the endpoint.

import type { S3ClientConfig } from "@aws-sdk/client-s3";

export const GCS_ENDPOINT = "https://storage.googleapis.com";
export const GCS_REGION = "auto";

/** Is this endpoint Google Cloud Storage's XML API (storage.googleapis.com, or a regional *.storage.googleapis.com)? */
export function isGcsEndpoint(endpoint: string | null | undefined): boolean {
  if (!endpoint) return false;
  try {
    const host = new URL(endpoint.trim()).hostname.toLowerCase();
    return host === "storage.googleapis.com" || host.endsWith(".storage.googleapis.com");
  } catch {
    return false;
  }
}

export interface S3Target {
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** The S3Client configuration for a destination: path-style for any custom endpoint (R2, MinIO, Cloud Storage), and Cloud Storage's checksum rule. */
export function s3ClientOptions(cfg: S3Target): S3ClientConfig {
  const gcs = isGcsEndpoint(cfg.endpoint);
  return {
    region: cfg.region || (gcs ? GCS_REGION : "us-east-1"),
    endpoint: cfg.endpoint,
    forcePathStyle: !!cfg.endpoint, // needed by R2/MinIO; Cloud Storage takes it too
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    ...(gcs ? { requestChecksumCalculation: "WHEN_REQUIRED" as const, responseChecksumValidation: "WHEN_REQUIRED" as const } : {}),
  };
}
