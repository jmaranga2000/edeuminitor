import assert from "node:assert/strict";
import test from "node:test";
import { PublicSchoolRegistrationSchema, PublicSupportRequestSchema } from "./public-site";

const registration = {
  governmentSchoolCode: "SCH-1042",
  schoolName: "Example Primary School",
  ownership: "PUBLIC",
  levels: ["PRIMARY"],
  instructionMode: "DAY",
  countyId: "11111111-1111-4111-8111-111111111111",
  subCountyId: "22222222-2222-4222-8222-222222222222",
  wardId: "33333333-3333-4333-8333-333333333333",
  physicalAddress: "Example road, near the market",
  latitude: -1.2864,
  longitude: 36.8172,
  contactName: "Jane Doe",
  contactRole: "HEAD_OF_SCHOOL",
  contactEmail: "JANE@EXAMPLE.ORG",
  contactPhone: "+254700000000",
  privacyConsent: true,
};

test("public school registration accepts valid school and in-country location fields", () => {
  const result = PublicSchoolRegistrationSchema.safeParse(registration);
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.contactEmail, "jane@example.org");
});

test("public school registration requires consent and rejects an occupied honeypot", () => {
  assert.equal(PublicSchoolRegistrationSchema.safeParse({ ...registration, privacyConsent: false }).success, false);
  assert.equal(PublicSchoolRegistrationSchema.safeParse({ ...registration, website: "https://spam.example" }).success, false);
});

test("public school registration rejects invalid geography identifiers and coordinate bounds", () => {
  assert.equal(PublicSchoolRegistrationSchema.safeParse({ ...registration, wardId: "not-a-uuid" }).success, false);
  assert.equal(PublicSchoolRegistrationSchema.safeParse({ ...registration, latitude: 89 }).success, false);
});

test("public support request validates its topic and minimum message length", () => {
  const request = {
    name: "Jane Doe",
    email: "JANE@EXAMPLE.ORG",
    topic: "REGISTRATION",
    message: "Please help me follow up on a school registration request.",
    privacyConsent: true,
  };
  const result = PublicSupportRequestSchema.safeParse(request);
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.email, "jane@example.org");
  assert.equal(PublicSupportRequestSchema.safeParse({ ...request, message: "Help" }).success, false);
});
