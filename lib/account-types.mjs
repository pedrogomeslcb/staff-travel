// Freelancer is a classification; all authorization continues to use role.
export function accountTypeOf(person){
  return person?.role==='admin'?'admin':(person?.isFreelancer===true||person?.is_freelancer===true)?'freelancer':'user';
}
export const accountLabel=person=>({admin:'Admin',user:'User',freelancer:'Freelancer'})[accountTypeOf(person)];
export const workspaceHeader={
  admin:'border-blue-950 bg-blue-950 text-white',
  user:'border-slate-300 bg-slate-100 text-slate-800',
  freelancer:'border-stone-300 bg-stone-100 text-stone-800',
};
