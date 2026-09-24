import { Button, Checkbox, Input, Label, Progress, Radio, Textarea } from "@clientflow/ui";
import {
  type InquiryRequirement,
  type InquirySubmission,
  inquirySubmission,
  integrationOptions,
  type ProjectType,
  projectTypes,
  scoreInquiry,
} from "@clientflow/validators";
import {
  type ComponentType,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useNavigate } from "react-router";
import { submitInquiry } from "./inquiry-api";
import {
  integrationLabels,
  projectTypeLabels,
  requirementLabels,
  requirementsFor,
} from "./inquiry-options";
import { type InquiryVerificationProps, TurnstileWidget } from "./turnstile-widget";

type Integration = (typeof integrationOptions)[number];

type WizardValues = {
  projectType: ProjectType | "";
  requirements: InquiryRequirement[];
  integrations: Integration[];
  designReadiness: "ready" | "partial" | "need-design" | "";
  requiresAuthentication: boolean;
  requiresPayments: boolean;
  budgetRange: "under-2k" | "2k-5k" | "5k-10k" | "10k-plus" | "unsure" | "";
  timeline: "flexible" | "one-to-two-months" | "two-to-four-weeks" | "under-two-weeks" | "";
  contactName: string;
  email: string;
  company: string;
  projectSummary: string;
  existingUrl: string;
  referenceUrls: string;
};

type ErrorMap = Record<string, string>;
export type InquirySubmitter = (
  brief: InquirySubmission,
  turnstileToken: string,
) => Promise<unknown>;

const initialValues: WizardValues = {
  projectType: "",
  requirements: [],
  integrations: [],
  designReadiness: "",
  requiresAuthentication: false,
  requiresPayments: false,
  budgetRange: "",
  timeline: "",
  contactName: "",
  email: "",
  company: "",
  projectSummary: "",
  existingUrl: "",
  referenceUrls: "",
};

const steps = [
  { title: "Project", fields: ["projectType"] },
  { title: "Scope", fields: ["requirements"] },
  {
    title: "Details",
    fields: [
      "integrations",
      "designReadiness",
      "requiresAuthentication",
      "requiresPayments",
      "budgetRange",
      "timeline",
    ],
  },
  {
    title: "Contact",
    fields: ["contactName", "email", "company", "projectSummary", "existingUrl", "referenceUrls"],
  },
  { title: "Review", fields: [] },
] as const;

function candidateFrom(values: WizardValues) {
  return {
    ...values,
    referenceUrls: values.referenceUrls
      .split(/\n|,/)
      .map((url) => url.trim())
      .filter(Boolean),
  };
}

function errorsFrom(values: WizardValues): ErrorMap {
  const result = inquirySubmission.safeParse(candidateFrom(values));

  if (result.success) {
    return {};
  }

  return result.error.issues.reduce<ErrorMap>((errors, issue) => {
    const field = String(issue.path[0] ?? "form");
    errors[field] ??= issue.message;
    return errors;
  }, {});
}

function toggle<T extends string>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function InquiryWizard({
  submitter = submitInquiry,
  Verification = TurnstileWidget,
}: {
  submitter?: InquirySubmitter;
  Verification?: ComponentType<InquiryVerificationProps>;
}) {
  const navigate = useNavigate();
  const [stepIndex, setStepIndex] = useState(0);
  const [values, setValues] = useState<WizardValues>(initialValues);
  const [errors, setErrors] = useState<ErrorMap>({});
  const [submissionError, setSubmissionError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string>();
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const currentStep = steps[stepIndex] ?? steps[0];
  const parsedBrief = useMemo(() => inquirySubmission.safeParse(candidateFrom(values)), [values]);
  const score = parsedBrief.success ? scoreInquiry(parsedBrief.data) : undefined;
  const handleTurnstileToken = useCallback((token: string | undefined) => {
    setTurnstileToken(token);
  }, []);

  useEffect(() => {
    const firstErrorField = Object.keys(errors)[0];
    if (firstErrorField) {
      document.getElementById(`inquiry-${firstErrorField}`)?.focus();
    }
  }, [errors]);

  function update<Value extends keyof WizardValues>(field: Value, value: WizardValues[Value]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const { [field]: ignored, ...remaining } = current;
      return remaining;
    });
    setSubmissionError(undefined);
  }

  function selectProjectType(projectType: ProjectType) {
    const allowedRequirements = requirementsFor(projectType);
    setValues((current) => ({
      ...current,
      projectType,
      requirements: current.requirements.filter((requirement) =>
        allowedRequirements.includes(requirement),
      ),
    }));
    setErrors({});
  }

  function validateCurrentStep() {
    const allErrors = errorsFrom(values);
    const fields = currentStep.fields;
    const stepErrors = Object.fromEntries(
      Object.entries(allErrors).filter(([field]) => fields.includes(field as never)),
    );

    setErrors(stepErrors);
    return Object.keys(stepErrors).length === 0;
  }

  function goNext() {
    if (!validateCurrentStep()) {
      return;
    }

    setStepIndex((index) => Math.min(index + 1, steps.length - 1));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (stepIndex < steps.length - 1) {
      goNext();
      return;
    }

    const allErrors = errorsFrom(values);
    if (Object.keys(allErrors).length > 0 || !parsedBrief.success) {
      setErrors(allErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmissionError(undefined);
    try {
      if (!turnstileToken) {
        setSubmissionError("Please complete the security verification before continuing.");
        return;
      }

      await submitter(parsedBrief.data, turnstileToken);
      navigate("/inquiry/success", { state: { contactName: parsedBrief.data.contactName } });
    } catch {
      setTurnstileToken(undefined);
      setTurnstileResetSignal((value) => value + 1);
      setSubmissionError(
        "We could not finish that step. Your answers are still here—please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const progressValue = ((stepIndex + 1) / steps.length) * 100;

  return (
    <section aria-labelledby="inquiry-title" className="space-y-8">
      <div className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
          Project brief
        </p>
        <h1
          className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
          id="inquiry-title"
        >
          Tell us what you are planning.
        </h1>
        <p className="max-w-2xl text-slate-600">
          A few focused questions help shape a practical next conversation. This guidance is not a
          quote.
        </p>
        <Progress
          label={`Step ${stepIndex + 1} of ${steps.length}: ${currentStep.title}`}
          value={progressValue}
        />
      </div>

      <form className="space-y-8" noValidate onSubmit={submit}>
        {stepIndex === 0 ? (
          <fieldset
            aria-describedby={errors.projectType ? "inquiry-projectType-error" : undefined}
            className="space-y-4"
            id="inquiry-projectType"
            tabIndex={-1}
          >
            <legend className="text-lg font-semibold text-slate-950">
              What kind of project is this?
            </legend>
            <p className="text-sm text-slate-600">
              Choose the closest fit. You can explain anything unusual later.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {projectTypes.map((projectType) => {
                const selected = values.projectType === projectType;
                const detail = projectTypeLabels[projectType];
                const inputId = `inquiry-projectType-${projectType}`;
                return (
                  <div className="relative" key={projectType}>
                    <Radio
                      aria-label={detail.label}
                      checked={selected}
                      className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none opacity-0"
                      id={inputId}
                      name="projectType"
                      onChange={() => selectProjectType(projectType)}
                      value={projectType}
                    />
                    <label
                      className="block cursor-pointer rounded-xl border border-slate-300 bg-white p-4 transition peer-checked:border-blue-700 peer-checked:bg-blue-50 hover:border-slate-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600"
                      htmlFor={inputId}
                    >
                      <span className="block font-semibold text-slate-950">{detail.label}</span>
                      <span className="mt-1 block text-sm text-slate-600">
                        {detail.description}
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>
            <FieldError error={errors.projectType} id="inquiry-projectType-error" />
          </fieldset>
        ) : null}

        {stepIndex === 1 && values.projectType ? (
          <fieldset
            aria-describedby={errors.requirements ? "inquiry-requirements-error" : undefined}
            className="space-y-4"
            id="inquiry-requirements"
            tabIndex={-1}
          >
            <legend className="text-lg font-semibold text-slate-950">
              What should this project include?
            </legend>
            <p className="text-sm text-slate-600">
              Select the priorities that matter now (up to six).
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {requirementsFor(values.projectType).map((requirement) => {
                const selected = values.requirements.includes(requirement);
                const inputId = `inquiry-requirement-${requirement}`;
                return (
                  <div className="relative" key={requirement}>
                    <Checkbox
                      checked={selected}
                      className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none opacity-0"
                      id={inputId}
                      onChange={() =>
                        update("requirements", toggle(values.requirements, requirement))
                      }
                    />
                    <label
                      className="block cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-3 font-medium text-slate-800 transition hover:border-slate-500 peer-checked:border-blue-700 peer-checked:bg-blue-50 peer-checked:text-blue-950 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600"
                      htmlFor={inputId}
                    >
                      {requirementLabels[requirement]}
                    </label>
                  </div>
                );
              })}
            </div>
            <FieldError error={errors.requirements} id="inquiry-requirements-error" />
          </fieldset>
        ) : null}

        {stepIndex === 2 ? (
          <div className="space-y-7">
            <fieldset
              aria-describedby={errors.integrations ? "inquiry-integrations-error" : undefined}
              className="space-y-3"
              id="inquiry-integrations"
              tabIndex={-1}
            >
              <legend className="text-lg font-semibold text-slate-950">
                Any integrations to plan for?
              </legend>
              <p className="text-sm text-slate-600">
                Select all that apply, or leave this blank for none.
              </p>
              <div className="flex flex-wrap gap-2">
                {integrationOptions.map((integration) => {
                  const selected = values.integrations.includes(integration);
                  const inputId = `inquiry-integration-${integration}`;
                  return (
                    <div className="relative" key={integration}>
                      <Checkbox
                        checked={selected}
                        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none opacity-0"
                        id={inputId}
                        onChange={() =>
                          update("integrations", toggle(values.integrations, integration))
                        }
                      />
                      <label
                        className="block cursor-pointer rounded-full border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 peer-checked:border-blue-700 peer-checked:bg-blue-50 peer-checked:text-blue-950 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600"
                        htmlFor={inputId}
                      >
                        {integrationLabels[integration]}
                      </label>
                    </div>
                  );
                })}
              </div>
              <FieldError error={errors.integrations} id="inquiry-integrations-error" />
            </fieldset>

            <fieldset
              aria-describedby={
                errors.designReadiness ? "inquiry-designReadiness-error" : undefined
              }
              className="space-y-3"
              id="inquiry-designReadiness"
              tabIndex={-1}
            >
              <legend className="text-lg font-semibold text-slate-950">
                How ready is the design?
              </legend>
              <RadioOption
                checked={values.designReadiness === "ready"}
                label="Ready to build"
                name="design-readiness"
                onChange={() => update("designReadiness", "ready")}
              />
              <RadioOption
                checked={values.designReadiness === "partial"}
                label="Some direction exists"
                name="design-readiness"
                onChange={() => update("designReadiness", "partial")}
              />
              <RadioOption
                checked={values.designReadiness === "need-design"}
                label="I need design support"
                name="design-readiness"
                onChange={() => update("designReadiness", "need-design")}
              />
              <FieldError error={errors.designReadiness} id="inquiry-designReadiness-error" />
            </fieldset>

            <fieldset className="space-y-3" id="inquiry-access-needs">
              <legend className="text-lg font-semibold text-slate-950">
                Are these capabilities needed?
              </legend>
              <CheckboxOption
                checked={values.requiresAuthentication}
                label="People need to sign in or have different access levels"
                onChange={(checked) => update("requiresAuthentication", checked)}
              />
              <CheckboxOption
                checked={values.requiresPayments}
                label="The project needs checkout, invoices, or subscription payments"
                onChange={(checked) => update("requiresPayments", checked)}
              />
            </fieldset>

            <div className="grid gap-6 sm:grid-cols-2">
              <SelectField
                error={errors.budgetRange}
                id="inquiry-budgetRange"
                label="Working budget"
                onChange={(value) => update("budgetRange", value as WizardValues["budgetRange"])}
                value={values.budgetRange}
              >
                <option value="">Choose a range</option>
                <option value="under-2k">Under $2k</option>
                <option value="2k-5k">$2k–$5k</option>
                <option value="5k-10k">$5k–$10k</option>
                <option value="10k-plus">$10k+</option>
                <option value="unsure">Not sure yet</option>
              </SelectField>
              <SelectField
                error={errors.timeline}
                id="inquiry-timeline"
                label="Ideal timeline"
                onChange={(value) => update("timeline", value as WizardValues["timeline"])}
                value={values.timeline}
              >
                <option value="">Choose a timeline</option>
                <option value="flexible">Flexible</option>
                <option value="one-to-two-months">1–2 months</option>
                <option value="two-to-four-weeks">2–4 weeks</option>
                <option value="under-two-weeks">Under 2 weeks</option>
              </SelectField>
            </div>
          </div>
        ) : null}

        {stepIndex === 3 ? (
          <div className="space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <TextField
                error={errors.contactName}
                id="inquiry-contactName"
                label="Your name"
                onChange={(value) => update("contactName", value)}
                value={values.contactName}
              />
              <TextField
                error={errors.email}
                id="inquiry-email"
                label="Email"
                onChange={(value) => update("email", value)}
                type="email"
                value={values.email}
              />
            </div>
            <TextField
              error={errors.company}
              id="inquiry-company"
              label="Company or organisation (optional)"
              onChange={(value) => update("company", value)}
              value={values.company}
            />
            <TextAreaField
              error={errors.projectSummary}
              id="inquiry-projectSummary"
              label="What would make this project successful?"
              onChange={(value) => update("projectSummary", value)}
              value={values.projectSummary}
            />
            <TextField
              error={errors.existingUrl}
              hint="Include https:// if you have an existing site."
              id="inquiry-existingUrl"
              label="Existing website (optional)"
              onChange={(value) => update("existingUrl", value)}
              type="url"
              value={values.existingUrl}
            />
            <TextAreaField
              error={errors.referenceUrls}
              hint="Add up to five full URLs, separated by commas or new lines."
              id="inquiry-referenceUrls"
              label="Reference links (optional)"
              onChange={(value) => update("referenceUrls", value)}
              value={values.referenceUrls}
            />
          </div>
        ) : null}

        {stepIndex === 4 && parsedBrief.success && score ? (
          <div className="space-y-6" id="inquiry-review">
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-800">
                Planning guidance
              </p>
              <h2 className="mt-2 text-2xl font-bold text-slate-950">
                {score.complexity.toLowerCase()} complexity
              </h2>
              <p className="mt-1 text-slate-700">
                Suggested engagement: {score.suggestedEngagement}.
              </p>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-slate-700">
                {score.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-slate-600">
                This is transparent planning guidance, not a binding quote or a decision about your
                inquiry.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-5 text-sm text-slate-700">
              <h2 className="font-semibold text-slate-950">Before you continue</h2>
              <p className="mt-2">
                Review your answers with Back if anything has changed. The next screen explains what
                happens after your brief is complete.
              </p>
            </div>
            <Verification onToken={handleTurnstileToken} resetSignal={turnstileResetSignal} />
          </div>
        ) : null}

        {submissionError ? (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">
            {submissionError}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-6">
          {stepIndex > 0 ? (
            <Button
              onClick={() => {
                setStepIndex((index) => index - 1);
                setErrors({});
              }}
              type="button"
              variant="outline"
            >
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button
            disabled={isSubmitting || (stepIndex === steps.length - 1 && !turnstileToken)}
            type="submit"
          >
            {stepIndex === steps.length - 1
              ? isSubmitting
                ? "Finishing…"
                : "Continue to next steps"
              : "Continue"}
          </Button>
        </div>
      </form>
    </section>
  );
}

function FieldError({ error, id }: { error?: string | undefined; id?: string | undefined }) {
  return error ? (
    <p className="text-sm font-medium text-red-700" id={id} role="alert">
      {error}
    </p>
  ) : null;
}

function TextField({
  error,
  hint,
  id,
  label,
  onChange,
  type = "text",
  value,
}: {
  error?: string | undefined;
  hint?: string | undefined;
  id: string;
  label: string;
  onChange: (value: string) => void;
  type?: "email" | "text" | "url";
  value: string;
}) {
  const descriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="grid gap-2 text-sm font-medium text-slate-800">
      <Label htmlFor={id}>{label}</Label>
      <Input
        aria-describedby={descriptionId}
        aria-invalid={Boolean(error)}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        type={type}
        value={value}
      />
      {hint ? (
        <span className="font-normal text-slate-600" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
      <FieldError error={error} id={`${id}-error`} />
    </div>
  );
}

function TextAreaField({
  error,
  hint,
  id,
  label,
  onChange,
  value,
}: {
  error?: string | undefined;
  hint?: string | undefined;
  id: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  const descriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="grid gap-2 text-sm font-medium text-slate-800">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        aria-describedby={descriptionId}
        aria-invalid={Boolean(error)}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      />
      {hint ? (
        <span className="font-normal text-slate-600" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
      <FieldError error={error} id={`${id}-error`} />
    </div>
  );
}

function SelectField({
  children,
  error,
  id,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  error?: string | undefined;
  id: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <div className="grid gap-2 text-sm font-medium text-slate-800">
      <Label htmlFor={id}>{label}</Label>
      <select
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={Boolean(error)}
        className="min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 shadow-sm outline-none focus-visible:border-blue-600 focus-visible:ring-2 focus-visible:ring-blue-200"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
      <FieldError error={error} id={`${id}-error`} />
    </div>
  );
}

function RadioOption({
  checked,
  label,
  name,
  onChange,
}: {
  checked: boolean;
  label: string;
  name: string;
  onChange: () => void;
}) {
  return (
    <Label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 font-normal text-slate-800">
      <Radio checked={checked} name={name} onChange={onChange} />
      {label}
    </Label>
  );
}

function CheckboxOption({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 font-normal text-slate-800">
      <Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </Label>
  );
}
