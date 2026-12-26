import AuthLayout from '../components/auth/AuthLayout';
import SignupForm from '../components/auth/SignupForm';

export default function SignupPage() {

  return (
    <div className="w-full">
      <AuthLayout
        heading="Start your streak"
        supportingText="Create your Quitmark account and start today."
      >
        <SignupForm />
      </AuthLayout>
    </div>
  );
}
