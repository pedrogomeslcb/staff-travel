import {useEffect,useState,useCallback} from 'react';
export function useViewPreference(userId,key,fallback){
 const storageKey=userId?'staff-planner:view:'+userId+':'+key:null;
 const read=()=>{try{const value=storageKey?sessionStorage.getItem(storageKey):null;return value===null?fallback:JSON.parse(value);}catch{return fallback;}};
 const [state,setState]=useState(()=>({key:storageKey,value:read()}));
 const value=state.key===storageKey?state.value:read();
 const setValue=useCallback(next=>setState(prev=>{const old=prev.key===storageKey?prev.value:read();const value=typeof next==='function'?next(old):next;try{if(storageKey)sessionStorage.setItem(storageKey,JSON.stringify(value));}catch{}return {key:storageKey,value};}),[storageKey]);
 return [value,setValue];
}
export function formatDate(value){
 if(!value)return '—';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const date=new Date(value+'T12:00:00Z');
 return Number.isNaN(date.getTime())?value:date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
}
