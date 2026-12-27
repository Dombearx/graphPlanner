import { useState } from 'react';
import { MAX_TAGS, MAX_TAG_LENGTH, cleanTag, cleanTags } from '../../../shared/tags.js';
import { Icon } from './ui.jsx';

export function TagList({ tags }) {
  if (tags.length === 0) return null;
  return (
    <div className="tag-list" title={tags.map((t) => `#${t}`).join(' ')}>
      {tags.map((tag) => (
        <span className="tag" key={tag}>#{tag}</span>
      ))}
    </div>
  );
}

/** Przełączniki tagów; nie zajmuje miejsca, dopóki żadnych tagów nie ma. */
export function TagFilter({ filter, className = '' }) {
  if (filter.available.length === 0) return null;
  return (
    <div className={`tag-filter ${className}`} role="group" aria-label="Filtruj po tagach">
      {filter.available.map((tag) => {
        const on = filter.active.includes(tag);
        return (
          <button key={tag} className={`tag ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => filter.toggle(tag)}>
            #{tag}
          </button>
        );
      })}
      {filter.active.length > 0 && (
        <button className="tag clear" onClick={filter.clear}>
          <Icon name="close" size={11} /> Wyczyść
        </button>
      )}
    </div>
  );
}

/** Pole tagów: Enter lub przecinek dodaje, Backspace w pustym polu usuwa ostatni. */
export function TagInput({ id, tags, suggestions, onChange }) {
  const [draft, setDraft] = useState('');
  const typed = cleanTag(draft);
  const hints = suggestions.filter((t) => !tags.includes(t) && t.includes(typed)).slice(0, 8);

  const add = (values) => {
    const next = cleanTags([...tags, ...values]);
    setDraft('');
    if (next.length !== tags.length) onChange(next);
  };

  return (
    <>
      <div className="input tag-input">
        {tags.map((tag) => (
          <button
            type="button"
            key={tag}
            className="tag"
            aria-label={`Usuń tag ${tag}`}
            onClick={() => onChange(tags.filter((t) => t !== tag))}
          >
            #{tag} <Icon name="close" size={10} />
          </button>
        ))}
        <input
          id={id}
          value={draft}
          maxLength={MAX_TAG_LENGTH + 1}
          disabled={tags.length >= MAX_TAGS}
          placeholder={tags.length === 0 ? 'np. dom, praca' : ''}
          autoComplete="off"
          onChange={(e) => {
            // Klawiatury telefonów nie zgłaszają klawisza przecinka, więc patrzymy na treść.
            if (e.target.value.includes(',')) add(e.target.value.split(','));
            else setDraft(e.target.value);
          }}
          onBlur={() => typed && add([draft])}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              e.preventDefault();
              add([draft]);
            } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
        />
      </div>
      {hints.length > 0 && tags.length < MAX_TAGS && (
        <div className="tag-list tag-hints">
          {hints.map((tag) => (
            <button
              type="button"
              key={tag}
              className="tag"
              aria-label={`Dodaj tag ${tag}`}
              // Bez utraty fokusu – inaczej do tagów trafiłby też niedopisany tekst.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add([tag])}
            >
              + {tag}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
