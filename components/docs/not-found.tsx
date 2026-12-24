export function NotFound({ email }: { email: string }) {
  return (
    <div className="td-center">
      <h1 className="page-title">You can’t open this document</h1>
      <p className="page-desc">It may have been deleted, or it was never shared with {email}. Ask its owner to invite you.</p>
    </div>
  );
}
