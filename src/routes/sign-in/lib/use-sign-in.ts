import { mutationOptions, useMutation } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { safeReturnTo } from "~/lib/session/sign-in-redirect";
import { getSessionService } from "~/services";

export function signInOptions(
	signIn: ReturnType<typeof getSessionService>["signIn"],
	returnTo: string | null,
	navigate: (path: string) => void,
) {
	return mutationOptions({
		mutationFn: signIn,
		meta: { handlesUnauthorized: true },
		onSuccess: () => navigate(safeReturnTo(returnTo)),
	});
}

/** Owns sign-in submission and the return navigation. */
export function useSignIn() {
	const [search] = useSearchParams();
	const signIn = useMutation(
		signInOptions(getSessionService().signIn, search.get("returnTo"), (path) =>
			window.location.assign(path),
		),
	);
	function submit(form: FormData) {
		signIn.mutate({
			email: String(form.get("email")),
			password: String(form.get("password")),
		});
	}
	return { submit, isPending: signIn.isPending, isError: signIn.isError };
}
