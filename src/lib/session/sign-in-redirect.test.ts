import { expect, test } from "vitest";
import { safeReturnTo } from "./sign-in-redirect";

test("return navigation keeps a local deep link including its search and fragment", () => {
	const target = "/projects/p1?order=due#details";
	expect(safeReturnTo(target)).toBe(target);
});

test("untrusted destinations fall back to the home page", () => {
	for (const value of [null, "settings", "https://other.invalid/path", "//other.invalid"]) {
		expect(safeReturnTo(value)).toBe("/");
	}
});
