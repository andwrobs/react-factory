import { useSignIn } from "./lib/use-sign-in";

/** Renders the sign-in form and its submission state. */
export function SignInPage() {
	const { submit, isPending, isError } = useSignIn();
	return (
		<main>
			<title>Sign in</title>
			<h1>Sign in</h1>
			<form action={submit}>
				<label>
					Email <input autoComplete="username" name="email" required type="email" />
				</label>
				<label>
					Password{" "}
					<input autoComplete="current-password" name="password" required type="password" />
				</label>
				<button disabled={isPending} type="submit">
					Sign in
				</button>
				{isError ? <p role="alert">That didn't work. Check both and try again.</p> : null}
			</form>
		</main>
	);
}
