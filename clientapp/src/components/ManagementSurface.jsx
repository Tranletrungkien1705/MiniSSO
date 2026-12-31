import React from 'react'
import './management-surface.css'
export function ManagementSurface({family,children}){
 return <section className="ssm-surface" data-ssm-family={family}><div className="ssm-context"><span/><strong>MINISSO</strong><small>{family==='users'?'TÀI KHOẢN & QUYỀN':family==='clients'?'ỨNG DỤNG & PHẠM VI':'BẢN QUYỀN & KIỂM TRA'}</small></div>{children}</section>
}
export const isRowSurface=e=>!e.target.closest('button,a,input,select,textarea,[role="button"]')
