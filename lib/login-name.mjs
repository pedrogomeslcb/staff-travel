// Format the standard first-initial/last-name username without blocking
// the primary administrator's existing email or legacy identifiers.
export function formatLoginName(value,previous=''){
  const text=value.trim();
  const standard=/^[a-z]\/[a-z]{1,3}$/i;
  const appended=standard.test(previous)&&text.startsWith(previous)&&text.length>previous.length;
  if(text.includes('@')){
    // The slash was added by the mask while typing a short email local part.
    return appended?text.replace('/',''):text;
  }
  if(/^[a-z]\/?[a-z]{1,3}$/i.test(text)){
    const letters=text.replace('/','').toUpperCase();
    return letters[0]+'/'+letters.slice(1);
  }
  if(/^[a-z]\/$/i.test(text))return text[0].toUpperCase();
  // Longer legacy identifiers and email local parts are not masked.
  return (appended?text.replace('/',''):text).toUpperCase();
}
