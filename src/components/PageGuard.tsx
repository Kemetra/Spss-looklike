import React from "react";
import { useI18n } from "../i18n";
import { damagedText } from "../i18n/damaged";

interface Props {
  children: React.ReactNode;
  /** Leaves a page that cannot be shown. Without it, the whole app is behind the guard. */
  onHome?: () => void;
}

/** What stands in the place of a page that could not be drawn. Without it, React takes the whole window away. */
const Instead: React.FC<{ error: unknown; again: () => void } & Pick<Props, "onHome">> = ({ error, again, onHome }) => {
  const { locale } = useI18n();
  const t = damagedText[locale];
  return (
    <div className="callout callout-err page-guard" role="alert">
      <div>
        <p>
          <strong>{t.title}</strong>
        </p>
        <p>{onHome ? t.text : t.whole}</p>
        <div className="row-wrap">
          {onHome && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => { again(); onHome(); }}>
              {t.home}
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={again}>
            {t.retry}
          </button>
          {!onHome && (
            <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
              {t.reopen}
            </button>
          )}
        </div>
        <details>
          <summary>{t.details}</summary>
          <code dir="ltr">{String(error)}</code>
        </details>
      </div>
    </div>
  );
};

/** Keeps the rest of the app when one page cannot be drawn. React asks for a class here. */
export class PageGuard extends React.Component<Props, { error: { was: unknown } | null }> {
  state = { error: null as { was: unknown } | null };
  static getDerivedStateFromError(was: unknown) {
    return { error: { was } };
  }
  render() {
    const { error } = this.state;
    return error ? <Instead error={error.was} again={() => this.setState({ error: null })} onHome={this.props.onHome} /> : this.props.children;
  }
}
