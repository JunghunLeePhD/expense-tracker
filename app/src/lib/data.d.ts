export type $Action = 'add' | 'remove' | 'update';
export type $Option$Id = $Option & $Id;
export type $Item$Id = $Item & $Id;
type $Id = { id: number };
export type $Option = {
	option: string;
	category: string;
};
export type $Item = {
	country: string;
	date: string;
	kind: string;
	method: stgring;
	owner: string;
	price: string;
	memo: string;
};
